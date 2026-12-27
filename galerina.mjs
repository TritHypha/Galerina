#!/usr/bin/env node
/**
 * galerina — Galerina program compiler and runner
 *
 * Usage:
 *   node galerina.mjs run <program.fungi>           # compile + run via Node.js WebAssembly
 *   node galerina.mjs build <program.fungi>         # compile to .wasm + .wat in build/
 *   node galerina.mjs check <program.fungi>         # type-check + governance only
 *   node galerina.mjs run <program.fungi> --invoke <flow> [args...]  # invoke a specific flow
 *
 * The WASM path:
 *   .fungi source → parseProgram → emitGIR → buildWATModuleFromGIR → renderWAT
 *               → assembleWAT (wabt) → WebAssembly.instantiate → run
 *
 * To use with wasmtime instead of Node:
 *   node galerina.mjs build program.fungi
 *   wasmtime --invoke main build/program.wasm
 *
 * Baseline (governance-cost, Stage-A tree-walker): 3,200 ops/sec
 * This WASM path:                                  ~1,880,000 ops/sec  (588×)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, lstatSync, appendFileSync, realpathSync } from "node:fs";
import { join, basename, dirname, resolve, sep, relative, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { execSync, spawnSync } from "node:child_process";
import { isProxy } from "node:util/types";
import { totalmem, freemem } from "node:os";

// ── Pre-governance ingest guard (threat-model: file-ingestion DoS) ────────────
// Untrusted .fungi is read into a JS string BEFORE any governance runs. The lexer's FUNGI-LEX-004 10MB guard
// is POST-allocation (it checks source.length AFTER the whole file is decoded), so a 500MB file commits
// +500MB RSS before being rejected, and a >512MB file throws an uncaught ERR_STRING_TOO_LONG that crashes
// the CLI with no diagnostic. This statSyncs the SIZE on disk first and fails CLOSED (returns null; the
// caller exits on a main path, continues on a batch path), so an oversized/unreadable file is rejected
// before the allocation it would otherwise exhaust the host with.
const MAX_SOURCE_BYTES = 10 * 1024 * 1024; // 10MB — mirrors the lexer's FUNGI-LEX-004 constant

/** Recursively collect .fungi files under root; refuse symlink roots and paths that escape root. */
export function collectFungiFiles(root) {
  const SKIP = new Set(["node_modules", "dist", "build", ".git", ".galerina"]);
  const out = [];
  let rootAbs;
  try {
    const st = lstatSync(root);
    if (st.isSymbolicLink()) return out;
    rootAbs = resolve(root);
  } catch {
    return out;
  }
  const contained = (p) => {
    const rel = relative(rootAbs, resolve(p));
    return !rel.startsWith("..") && !isAbsolute(rel);
  };
  const walk = (dir) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const p = join(dir, e.name);
      if (e.isSymbolicLink() || !contained(p)) continue;
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p); }
      else if (e.isFile() && e.name.endsWith(".fungi")) out.push(p);
    }
  };
  try {
    const st = lstatSync(rootAbs);
    if (st.isFile()) {
      if (rootAbs.endsWith(".fungi")) out.push(rootAbs);
    } else if (st.isDirectory()) walk(rootAbs);
  } catch { /* missing root → no files */ }
  return out;
}

async function cliGovernanceRoot() {
  const { delegatedGovernanceRoot } = await import("./packages/fungi/core/governance-revocation/host/program-signing.mjs");
  return delegatedGovernanceRoot(".");
}

async function productionOrDevRevocation(rootDir = ".") {
  const { loadGovernanceRevocations } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
  const snapshot = loadGovernanceRevocations(rootDir);
  return (keyId) => snapshot.isRevoked(keyId);
}

// ── Repo-relative source paths in COMMITTED artifacts (no-absolute-local-paths) ──
// .lmanifest{,.json} + governance-impact.json record sourceFile. An absolute input
// path (rebuild-fusable-packages passes one) would leak the local user home into a
// tracked artifact (audit-path-leak windows-user-home class — leaked 2026-07-10).
// Record repo-relative (POSIX) whenever the source sits under the working dir;
// paths OUTSIDE the repo (scratch/temp builds) stay as given — their artifacts
// land outside the tree and are never committed.
function toRepoRelative(p) {
  const norm = String(p).replace(/\\/g, "/");
  const root = process.cwd().replace(/\\/g, "/").replace(/\/+$/, "") + "/";
  return norm.startsWith(root) ? norm.slice(root.length) : norm;
}

function readUntrustedSource(path) {
  try {
    const st = statSync(path);
    if (st.size > MAX_SOURCE_BYTES) {
      console.error(`❌ FUNGI-LEX-004: ${path} is ${(st.size / 1048576).toFixed(1)}MB, over the ${MAX_SOURCE_BYTES / 1048576}MB source limit — refusing to read (fail-closed).`);
      return null;
    }
    return readFileSync(path, "utf8");
  } catch (e) {
    console.error(`❌ FUNGI-BACKEND-001: could not read ${path} — ${e instanceof Error ? e.message : String(e)} (fail-closed).`);
    return null;
  }
}

// ── Auto assimilation memory budget ──────────────────────────────────────────
// Called when boot.fungi declares `assimilation_memory_budget: auto`
// OR when the governance block is omitted entirely (auto is the default).
//
// Formula: min(available_RAM * 0.20, 256MB)
// Conservative: 20% of currently free RAM, hard ceiling of 256MB.
//
// Tiers based on available RAM:
//   < 4GB  → 10% of free RAM, ceiling 50MB   (constrained / container)
//   4–16GB → 20% of free RAM, ceiling 128MB  (developer workstation)
//   > 16GB → 20% of free RAM, ceiling 256MB  (server / production)
//
// Developers can always override with an explicit value:
//   governance { assimilation_memory_budget: 50MB }  ← fixed ceiling
//   governance { assimilation_memory_budget: auto }  ← this function
//   governance { assimilation_memory_budget: auto max 100MB } ← auto with cap
function computeAutoAssimilationBudgetMB(explicitMaxMB = null) {
  const totalMB  = Math.round(totalmem()  / (1024 * 1024));
  const freeMB   = Math.round(freemem()   / (1024 * 1024));

  let ceilingMB;
  if (totalMB < 4096)       ceilingMB = 50;   // < 4GB  → 50MB ceiling
  else if (totalMB < 16384) ceilingMB = 128;  // 4–16GB → 128MB ceiling
  else                      ceilingMB = 256;  // > 16GB → 256MB ceiling

  // If explicit max provided, use the smaller of the two
  if (explicitMaxMB !== null) ceilingMB = Math.min(ceilingMB, explicitMaxMB);

  const autoBudgetMB = Math.round(freeMB * 0.20);
  return Math.min(autoBudgetMB, ceilingMB);
}

// ── Plugin blacklist (panic-as-security) ──────────────────────────────────
// Any plugin that fires an unexpected trap (not from a governed invariant)
// is blacklisted. The Tower refuses to load blacklisted plugin versions.
function loadPluginBlacklist() {
  const path = "build/plugin-blacklist.json";
  if (!existsSync(path)) return [];
  try { return JSON.parse(readFileSync(path, "utf-8")); } catch { return []; }
}

function blacklistPlugin(pluginId, reason) {
  const path = "build/plugin-blacklist.json";
  mkdirSync("build", { recursive: true });
  const list = loadPluginBlacklist();
  if (!list.find(e => e.pluginId === pluginId)) {
    list.push({ pluginId, reason, blacklistedAt: new Date().toISOString() });
    writeFileSync(path, JSON.stringify(list, null, 2));
    console.log(`  [BLACKLISTED] Plugin blacklisted: ${pluginId} — ${reason}`);
  }
}

const __dir = dirname(fileURLToPath(import.meta.url));
const compilerPath = new URL("packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href;

// ── Always-counted SECURITY type-checker codes (S1/S2, battery bridge 0148 F1/F2) ──
// The rest of the FUNGI-TYPE-* class is DEV-ADVISORY in plain `check` / tolerated by `build`
// (folded in only under --strict-types) because ~150 baseline files carry unmigrated type
// errors / checkTypeRef false positives — folding them all would red the corpus. But two of
// those codes are not type NITS, they are fail-OPEN SECURITY holes that must fail CLOSED on
// every surface (plain check exit≠0 AND build refusal), exactly like the INTEGRITY_EFFECT_CODES
// carve-out does for effect codes (galerina.mjs:2058 / the always-fail-closed set):
//   FUNGI-TYPE-033     an `if`/`while` condition that is not Bool — `if <Verdict>`/`if <Int>`
//                      branches control flow on a non-boolean (F1): a verdict coerced to truthy
//                      turns UNKNOWN/DENY into a taken branch (fail-open). Use check(){} for K3.
//   FUNGI-GOV-3VL-004  an ordered comparison on a Verdict (`v >= 1`, `v > 0`) — authorization is
//                      `== Verdict.Allow` ONLY; the K3 order is for the algebra, and an ordered
//                      test fails OPEN the instant an out-of-domain value appears (F2).
//   FUNGI-K3-001       a mixed Verdict×Bool boolean operand (`v and b`, S3 / battery F3) — the code's
//                      own message says it "silently turns UNKNOWN into a decision (fail-open)". Direct
//                      analog of 3VL-004. (The OTHER two F3 cases — `v == b`, `return 2` as Verdict —
//                      surface via GENERIC FUNGI-TYPE-004/008, which have 17/31 live corpus sites, so
//                      they are NOT surgically promotable here; they need dedicated K3 codes — an open
//                      design question routed to R&D, bridge 0170.)
//   FUNGI-GOV-3VL-003  a `match` on a Verdict whose wildcard `_` covers the DENY arm (S3 / R&D 0169) —
//                      a fail-open: DENY is silently swept into the catch-all default instead of being
//                      handled explicitly. (R&D also named 3VL-005/006, but MEASURED: neither is emitted
//                      by checkTypes — absent from type-checker.ts — so they do NOT ride this advisory
//                      bucket; if they exist they are governance-verifier codes, already counted. 0170.)
//   FUNGI-K3-002       `!v` boolean-negates a Verdict (turns a trit into a decision — fail-open, the
//                      `!`-on-Verdict form is the direct analog of K3-001) / `flip` applied to a
//                      non-Verdict (K3-negation on the wrong type). Both are checkTypes governance errors.
//   FUNGI-K3-003       an `all{}`/`any{}` K3 min/max fold with a non-Verdict operand — a non-Verdict
//                      silently coerced into a governance fold produces an unsound verdict.
//   FUNGI-K3-004       a Verdict compared to a non-Verdict (`v == b`, S3/A9, R&D 0174) — authorization is
//                      `== Verdict.Allow` (Verdict==Verdict); comparing a verdict to a Bool/Int coerces a
//                      K3 value into a boolean decision (fail-open). Minted BEFORE the generic TYPE-004.
//   FUNGI-K3-005       a non-Verdict value returned where Verdict is declared (`return 2` as Verdict, S3/A9,
//                      R&D 0174) — an out-of-K3-domain value smuggled into a governance result (fail-open).
//                      Minted BEFORE the generic TYPE-008.
// The full FUNGI-K3-* / FUNGI-GOV-3VL-* family that checkTypes emits {TYPE-033 aside} is now HERE — an
// INVARIANT GATE (tests/security-type-codes-invariant.test.mjs) asserts every such code the type-checker
// emits is in THIS set, so a future governance/verdict code cannot silently rejoin the advisory bucket
// (the F1/F2/F3 fail-open class, made unrepresentable). Corpus blast radius MEASURED 0/460 .fungi for ALL
// of these (latent-prevention). SINGLE source of truth: both the `check` advisory path and the `build`
// govErrors gate read THIS set (a duplicated security set could drift).
// FUNGI-TYPE-034 is the protected/redacted label-integrity gate: a sensitivity
// label is not a cast, so direct cross-label assignment must fail closed.
const SECURITY_TYPE_CODES = new Set(["FUNGI-TYPE-033", "FUNGI-TYPE-034", "FUNGI-GOV-3VL-004", "FUNGI-K3-001", "FUNGI-GOV-3VL-003", "FUNGI-K3-002", "FUNGI-K3-003", "FUNGI-K3-004", "FUNGI-K3-005", "FUNGI-INT-OVF-001"]);
// S2 X-DUP (2026-10-22): two top-level flows of one name in ONE program are refused with FUNGI-NAME-002
// (DuplicateName) by check, build and run alike. Before this, check printed "0 errors" and build only fell over
// in the backend (wabt "redefinition of function"), so a flattened composition was one backend change away
// from silently binding every caller to whichever copy won. Zero-trust choice: refuse in the front end, every
// mode; a flow whose name is not a string is refused too. Rejected: last-wins / first-wins resolution.
function duplicateFlowDiagnostics(flows) {
  const seen = new Set();
  const out = [];
  for (const f of flows ?? []) {
    const n = f?.name;
    if (typeof n !== "string" || n === "") {
      out.push({ code: "FUNGI-NAME-002", severity: "error", message: "a top-level flow has no readable name — refusing (fail-closed)" });
      continue;
    }
    if (seen.has(n)) {
      out.push({ code: "FUNGI-NAME-002", severity: "error", message: `flow '${n}' is declared more than once at top level — refusing (fail-closed), never last-wins`, location: f.location });
      continue;
    }
    seen.add(n);
  }
  return out;
}

async function main() {
  const invokedName = basename(process.argv[1] ?? "galerina")
    .toLowerCase()
    .replace(/\.(?:cmd|exe|mjs|js)$/, "");
  const entrypointId = invokedName === "fungi" ? "fungi" : "galerina";
  let productModule;
  try {
    productModule = await import(compilerPath);
  } catch (error) {
    const requestedCommand = process.argv[2] ?? "help";
    const prefix = requestedCommand === "fuse"
      ? "FUNGI-FUSE-HYBRID-VERIFIER-UNAVAILABLE: "
      : "Compiler unavailable: ";
    console.error(`${prefix}${error instanceof Error ? error.message : "compiler module unavailable"} — refusing (fail-closed)`);
    process.exit(1);
  }
  const productAdmission = productModule.resolveProductCliSelection(entrypointId, process.argv.slice(2));
  if (!productAdmission.ok) {
    console.error(`${productAdmission.code}: product selection refused before discovery`);
    process.exit(2);
  }
  let [command = "help", ...rest] = productAdmission.remainingArgs;

  if (command === "build-slide-package") {
    const { emitReceiptBoundSlidePackageResult, runReceiptBoundSlidePackageCli } = await import(
      new URL("scripts/build-receipt-bound-slide-package.mjs", import.meta.url).href
    );
    emitReceiptBoundSlidePackageResult(await runReceiptBoundSlidePackageCli(rest));
    return;
  }

  if (command === "test") {
    const { runTestCli } = await import(
      new URL("./packages/fungi/core/mutation-testing/host/passive-cli.mjs", import.meta.url).href
    );
    process.exitCode = await runTestCli(rest);
    return;
  }

  // ── `generate tests` — canonical surface for contract-driven test obligations (0016) ──
  // This command was historically `gen-tests`; it is now the two-word `galerina generate tests`.
  // Normalize the subcommand into an internal dispatch token (the literal string "generate tests",
  // which contains a space and therefore can never equal a single shell argv token) and drop the
  // consumed `tests` token, leaving the downstream `fungiFile = rest[0]` + parse pipeline unchanged.
  if (command === "generate") {
    if (rest[0] === "tests") {
      command = "generate tests";
      rest = rest.slice(1);
    } else {
      console.error(`Unknown 'generate' subcommand: '${rest[0] ?? ""}'. Did you mean:  galerina generate tests <file.fungi> [--tap]`);
      process.exit(1);
    }
  }
  // The old `gen-tests` spelling was renamed to `generate tests` — redirect rather than 404 silently.
  if (command === "gen-tests") {
    console.error("`galerina gen-tests` was renamed. Use:  galerina generate tests <file.fungi> [--tap]");
    process.exit(1);
  }

  // ── `gate <subcommand>` — routed to the compiler package's CLI ──
  // GD-024's class, and it caught me a second time: that defect was "the ROOT
  // entry point has no .gate routing; round one wired only the compiler
  // package's own CLI". Wiring `from-pattern` into the package CLI alone would
  // have reproduced it exactly — `galerina gate from-pattern …` fell through to
  // the file pipeline and tried to stat a file called `from-pattern`.
  //
  // Delegated rather than reimplemented: one implementation, so the two entry
  // points cannot drift. spawnSync with shell:false and an argv ARRAY — a
  // pattern is hostile-shaped input by nature (it is full of shell
  // metacharacters) and must never reach a shell string.
  if (command === "gate") {
    const cliPath = new URL(
      "./packages-ts/galerina-core-compiler/dist/cli.js",
      import.meta.url,
    );
    const result = spawnSync(process.execPath, [fileURLToPath(cliPath), "gate", ...rest], {
      stdio: "inherit",
      shell: false,
    });
    process.exit(result.status ?? 1);
  }

  if (command === "help" || command === "--help" || command === "-h") {
    console.log(`galerina — Galerina compiler + runtime (Phase 27 WASM)

Commands:
  galerina run <file.fungi> [--invoke <flow>] [args...]   compile .fungi → WASM → run
                                                      (--invoke targets pure flows returning a primitive Int/Bool;
                                                       args are ints or true/false. Secure/effectful flows run in
                                                       the governed runtime, not the raw WASM --invoke surface.)
  galerina run <file.fungi> --invoke <flow> --governed    run ANY flow through the GOVERNED runtime (#125): contract
                                                       enforcer + fail-closed capability host (only declared effects)
                                                       + audit. Required for secure/effectful flows; fail-closed.
  galerina run <file.fungi> --signed-artifact [--invoke <flow>]   run only the existing signed artifact; never rebuild
  galerina build <file.fungi>                             compile → build/<name>.wasm + .wat + .lmanifest
  galerina build --package <dir>                        compile a package's /src → governed .wasm in <dir>/dist/ (fusable, emits .fuse.json)
  galerina build --package <dir> --no-refresh           ...without refreshing the //fungi: dependency metadata (reproducible CI)
  galerina fuse <dir...> [--invoke <pkg>:<export>]       host-link a SET of built packages (multi-module; deny-by-default, fail-closed)
  galerina deps <file.fungi> [--flow <name>]              print generated //fungi: USES/USEDBY/IMPACT/COMPLEXITY for a file
  galerina deps <file.fungi> --write                      write the //fungi: metadata into that file (machine-owned tier)
  galerina deps --all [dir] [--write]                   refresh //fungi: across EVERY .fungi in the app (cross-file; default dir = cwd)
  galerina deps --all [dir] --check                     CI gate: exit 1 if any //fungi: is stale (don't write)
  galerina check <file.fungi>                             type-check + governance verify
  galerina check <file.fungi> --diff                      show change class vs HEAD~1 before pushing
  galerina check --what-if <policy.fungi>                 shadow policy analysis (dry run)
  galerina check --what-if <policy.fungi> <file.fungi>      what-if against single file
  galerina verify <file.fungi>                            DRCM Phase 3 admission gate — verify manifest
  galerina test [file.fungi | directory] [--mutations | --no-mutations] [--mutation-config <relative.json>] [--json]
                                                       run behavioural tests and passive mutation testing (default on)
  galerina generate tests <file.fungi> [--tap]            contract-driven test obligations (0016) — 5 dimensions; --tap = TAP plan
  galerina manifest-to-dot <file.fungi>                   export manifest as Graphviz DOT for DAG audit
  galerina init-env                                      validate capabilities against root policy
  galerina keygen                                        generate Ed25519 signing keypair for manifests
  galerina keygen --hybrid                               generate hybrid Ed25519 + ML-DSA-65 (PQ) keypair (#34)
  galerina deploy <file.fungi> [--tag <image>]            run full deploy pipeline (check+build+verify+health)
  galerina budget                                        show auto assimilation_memory_budget for this machine
  galerina version                                      show version and runtime status
  galerina diagnostic                                    run diagnostic fault-injection benchmark suite
  galerina border-check                                  validate all plugin schemas in governance/plugins/
  galerina kb-graph [--all]                              scan ../ZTF-Knowledge-Bases/ cross-reference graph
  galerina ledger <egress-dir> [--json]                  build hash-linked compliance report from audit-egress
  galerina new <target-dir> [--name <pkg>]               scaffold an opinionated secure governed package
  galerina new app <target-dir> [--name <app>]           scaffold a governed app (App.fungi + App.manifest + flows/ deps/ proofs/)
  galerina infer <file.fungi> [--invoke F] [--prompt P] [--model M]   run governed AI inference from a flow's ai {} contract

Examples:
  galerina run   governance-cost.fungi --invoke main
  galerina build governance-cost.fungi
  galerina check examples/auth-service/verifyPassword.fungi

  # After build, run the raw WASM binary without Node.js:
  wasmtime --invoke main build/governance-cost.wasm

Install (if galerina not yet on PATH):
  cd <projects>\\Galerina && npm link       (Windows cmd.exe)
  cd <projects>/Galerina && npm link        (Git Bash / Linux)

Baseline comparison (governance-cost):
  Stage-A tree-walker (governed):  3,200 ops/sec
  This WASM path:                  ~1,880,000 ops/sec  (588×)
`);
    return;
  }

  // ── galerina version — show version and runtime status (#117) ─────────────────
  if (command === "version" || command === "--version" || command === "-v") {
    const v = JSON.parse(readFileSync("version.json", "utf-8"));
    console.log(`Galerina ${v.version} (${v.stage})`);
    console.log(`  Runtime:  ${v.runtime}`);
    console.log(`  DRCM:     ${v.drcmPhases}`);
    console.log(`  Tests:    ${v.testCount} tests / ${v.packageCount} packages`);
    console.log(`  Status:   ${v.milestone}`);
    process.exit(0);
  }

  // ── galerina deploy — full governed deploy pipeline (#112) ─────────────────────
  // Runs: governance check → build WASM → verify manifest → health check
  // Prints OCI packaging instructions for Dockerfile.galerina + deploy-linux.sh
  if (command === "deploy") {
    const tagIdx = rest.indexOf("--tag");
    const imageTag = tagIdx >= 0 ? rest[tagIdx + 1] : "galerina-app:latest";
    // Flag-order-robust target = the .fungi arg, EXCLUDING flag-consumed tokens. AUDIT FIX: a `.fungi` value
    // passed to `--tag` must not be mistaken for the deploy target (`--tag evil.fungi real.fungi` shadowing).
    const consumed = new Set(tagIdx >= 0 ? [tagIdx, tagIdx + 1] : []);
    const fungiFile = rest.find((a, i) => !consumed.has(i) && !a.startsWith("--") && /^[A-Za-z0-9_./\\-]+\.fungi$/.test(a));
    if (!fungiFile) {
      console.error("Usage: galerina deploy <file.fungi> [--tag <image-tag>] [--dev]");
      process.exit(1);
    }
    // A deploy is inherently a PRODUCTION action, so the pipeline runs under GALERINA_PROFILE=production by
    // default — build must sign, and `verify` enforces the signature + revocation (fail-closed). This closes
    // the fail-open where `galerina deploy` inherited the ambient (dev) profile and shipped UNSIGNED code.
    // `--dev` opts into a non-production deploy (delegated or in-memory development signing) for local testing.
    // AUDIT FIX: --dev must NOT silently defeat an ops-enforced production posture. If the inherited
    // environment resolves to production, refuse the downgrade unless --force-dev is given explicitly.
    const devDeploy = rest.includes("--dev");
    if (devDeploy && !rest.includes("--force-dev")) {
      const { resolveSigningProfile } = await import("./governance/profile.mjs");
      // --dev is itself an explicit choice when no profile is configured.
      const configured = String(process.env.GALERINA_PROFILE ?? "").trim();
      if (configured !== "" && resolveSigningProfile(process.env.GALERINA_PROFILE).profile === "production") {
        console.error("❌ Refusing --dev: the environment set GALERINA_PROFILE=production. A dev deploy would sign with a throwaway key and skip the production admission gate. Pass --force-dev to override (you are deliberately deploying unsigned).");
        process.exit(2);
      }
    }
    const deployProfile = devDeploy ? "dev" : "production";

    // SECURITY (2026-06-06): validate the user-supplied path and NEVER interpolate it
    // into a shell string. A `.fungi` path containing shell metacharacters (backticks,
    // ;, |, $(), …) would otherwise be executed by the shell. We reject obviously
    // hostile input and dispatch via argv-based spawnSync with shell:false.
    if (!/^[A-Za-z0-9_./\\-]+\.fungi$/.test(fungiFile)) {
      console.error(`❌ Refusing to deploy: '${fungiFile}' is not a safe .fungi path (alphanumerics, _ . / \\ - only, must end in .fungi).`);
      process.exit(2);
    }
    // AUDIT FIX (path traversal): the safe-char regex still admits `../../../x.fungi`. Confine the target to
    // the project root — a deploy must never compile/ship an out-of-tree file or clobber a build artifact by
    // basename collision. Reject any `..` segment and any path that resolves outside cwd.
    const root = resolve(process.cwd());
    const absTarget = resolve(fungiFile);
    const hasDotDot = fungiFile.split(/[\\/]/).includes("..");
    if (hasDotDot || !(absTarget === root || absTarget.startsWith(root + sep))) {
      console.error(`❌ Refusing to deploy: '${fungiFile}' resolves outside the project root (no '..' / out-of-tree paths).`);
      process.exit(2);
    }
    if (!existsSync(fungiFile)) {
      console.error(`❌ Deploy target not found: ${fungiFile}`);
      process.exit(2);
    }

    console.log(`\n🏰 Galerina Deploy — ${fungiFile}`);
    console.log(`   Image tag: ${imageTag}`);
    console.log(devDeploy
      ? `   Profile:   dev  ⚠️  --dev: NON-PRODUCTION deploy — signing/admission NOT enforced (local testing only)`
      : `   Profile:   production  (build signs · verify enforces signature + revocation, fail-closed)`);
    console.log("");

    // Run every step under the deploy profile so build signs and verify enforces (or stays lenient in --dev).
    const stepEnv = { ...process.env, GALERINA_PROFILE: deployProfile };
    // Always dispatch to this CLI, including when the project is outside the installation.
    const self = fileURLToPath(import.meta.url);
    // argv arrays — NOT shell strings. spawnSync(shell:false) passes each arg verbatim,
    // so path contents can never be interpreted as shell syntax.
    const steps = [
      { name: "Governance check", argv: [self, "check", fungiFile] },
      { name: "Build WASM",       argv: [self, "build", fungiFile] },
      { name: "Verify manifest",  argv: [self, "verify", fungiFile] },
      // --governed: the health-check module has a secure flow (audit.write), so the plain WASM --invoke
      // instantiation can't satisfy the host imports. Run it through the governed interpreter instead.
      { name: "Health check",     argv: [self, "run", "examples/deployment/health-check.fungi", "--invoke", "getHealthStatus", "--governed"] },
    ];

    let developmentDeployReceipt;
    for (const step of steps) {
      process.stdout.write(`  ⏳ ${step.name}...`);
      // Preserve module preloads across deploy steps, as automatic source runs do.
      const loaderArgs = [];
      for (let i = 0; i < process.execArgv.length; i++) {
        const arg = process.execArgv[i];
        if (arg === "--import") {
          loaderArgs.push(arg);
          if (i + 1 < process.execArgv.length) loaderArgs.push(process.execArgv[++i]);
        } else if (arg === "--experimental-test-module-mocks" || arg.startsWith("--import=") || arg.startsWith("--disable-warning=")) {
          loaderArgs.push(arg);
        }
      }
      const stepArgs = [...step.argv];
      if (devDeploy && developmentDeployReceipt && step.name === "Verify manifest") {
        stepArgs.push("--dev-receipt", developmentDeployReceipt);
      }
      const r = spawnSync(process.execPath, [...loaderArgs, ...stepArgs], { cwd: process.cwd(), encoding: "utf-8", timeout: 60000, shell: false, env: stepEnv });
      if (r.status === 0 && devDeploy && step.name === "Build WASM") {
        const prefix = "Development verification receipt (public): ";
        const line = String(r.stdout ?? "").split(String.fromCharCode(10)).map(l => l.trim()).find(l => l.startsWith(prefix));
        if (line) developmentDeployReceipt = line.slice(prefix.length).trim();
      }
      if (r.status !== 0) {
        console.log(`  ❌ ${step.name} FAILED`);
        console.error((r.stderr || r.stdout || r.error?.message || "").toString());
        process.exit(1);
      }
      console.log(`  ✅ ${step.name}`);
    }

    console.log(`\n✅ Deploy pipeline complete`);
    console.log(`   WASM:     build/`);
    console.log(`   Receipts: build/receipt-ledger/receipts.jsonl`);
    console.log(`   Audit:    build/audit-log/audit-log.jsonl`);
    console.log(`\n   OCI packaging: see scripts/Dockerfile.galerina`);
    console.log(`   Deployment:     ./scripts/deploy-linux.sh ${fungiFile}\n`);
    process.exit(0);
  }

  // ── galerina init-env — validate capabilities against root governance policy (#65) ─
  // Must be checked BEFORE fungiFile requirement since it takes no file argument.
  if (command === "init-env") {
    const m2 = await import(compilerPath);
    const { readdirSync: rds } = await import("node:fs");
    const scanDir = (dir) => {
      try { return rds(dir).filter(f => f.endsWith(".fungi")).map(f => `${dir}/${f}`); }
      catch { return []; }
    };
    const flowFiles = [...scanDir("flows"), ...scanDir("examples/auth-service"), ...scanDir("tests/patterns")];
    let allFlows = 0, violations = 0;
    console.log(`galerina init-env — scanning ${flowFiles.length} flow file(s) for policy violations`);
    let unanalyzable = 0;
    for (const file of flowFiles) {
      try {
        const src = readFileSync(file, "utf8");
        const p = m2.parseProgram(src, file, { requireVersionHeader: true });
        // H8 (threat-model) — a file that does not PARSE cleanly cannot be fully analyzed, so its parse
        // errors ARE violations (unknown → deny). init-env previously inspected only GOVERNANCE
        // diagnostics, so a truncated/garbage/half-parsed flow (parse errors but 0 governance errors on
        // the partial AST) read as CLEAN — a governance-scan evasion. Counting them makes the dev tool
        // LOCATE the unanalyzable file (and the non-zero exit fails CI).
        const parseErrs = (p.diagnostics ?? []).filter(d => d.severity === "error");
        if (parseErrs.length > 0) {
          violations += parseErrs.length;
          parseErrs.slice(0, 3).forEach(d => console.log(`  ❌ ${file}: ${d.code} — ${d.message.slice(0, 100)} (parse error — file cannot be fully analyzed)`));
        }
        const fx = m2.checkEffects(p.flows, p.ast);
        const g = m2.verifyGovernance(p.ast, p.flows, fx, "dev");
        allFlows += p.flows.length;
        const errs = g.diagnostics.filter(d => d.severity === "error");
        if (errs.length > 0) {
          violations += errs.length;
          errs.forEach(d => console.log(`  ❌ ${file}: ${d.code} — ${d.message.slice(0, 100)}`));
        }
      } catch (e) {
        // H8 (threat-model) — a file the governance gate CANNOT analyze must FAIL the scan, never be
        // silently skipped as analyzed-clean. Otherwise a crafted flow that crashes the verifier escapes
        // the baseline ("governance-scan evasion"). Unknown → deny: count it as a hard violation so the
        // dev tool (init-env) LOCATES it (FUNGI-SCAN-UNANALYZABLE) and the non-zero exit fails CI.
        unanalyzable++; violations++;
        console.log(`  ❌ ${file}: FUNGI-SCAN-UNANALYZABLE — could not parse/verify (${String(e?.message ?? e).slice(0, 100)}) — a file the gate cannot analyze FAILS the scan`);
      }
    }
    if (violations === 0) {
      console.log(`✅ init-env: ${allFlows} flows scanned, 0 violations — clean baseline for diffing`);
    } else {
      console.log(`⚠️  init-env: ${allFlows} flows scanned, ${violations} violation(s)${unanalyzable ? ` (incl. ${unanalyzable} UNANALYZABLE → fail-closed)` : ""} — review before committing`);
      process.exit(2);
    }
    return;
  }

  // ── galerina keygen — generate Ed25519 signing keypair for manifest governance (#107) ─
  // Stage A: Ed25519 (Node.js native crypto)
  // Stage B: ML-DSA-65 (NIST FIPS 204) — upgrade once Node.js adds FIPS 204 support
  if (command === "keygen") {
    const { generateKeyPairSync, randomBytes, createPublicKey, createPrivateKey } = await import("node:crypto");
    const { writeFileSync: wfs, mkdirSync: mds, chmodSync: chm } = await import("node:fs");
    const { join: pjoin } = await import("node:path");

    // ── #34: hybrid Ed25519 + ML-DSA-65 (NIST FIPS 204) keygen — wires the shipped, tested
    // generateHybridGovernanceKeyPair into the offline key ceremony. Opt-in via --hybrid/--pq; the
    // Ed25519 material stays byte-compatible with the legacy path (DER→PEM) so existing verify works.
    if (rest.includes("--hybrid") || rest.includes("--pq")) {
      const keyId = randomBytes(8).toString("hex");
      const cc = await import(new URL("packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
      const kp = await cc.generateHybridGovernanceKeyPair(keyId);
      const pubPem = createPublicKey({ key: Buffer.from(kp.publicKey), format: "der", type: "spki" }).export({ type: "spki", format: "pem" });
      const privPem = createPrivateKey({ key: Buffer.from(kp.privateKey), format: "der", type: "pkcs8" }).export({ type: "pkcs8", format: "pem" });
      mds("governance", { recursive: true });
      const pubKeyPath = pjoin("governance", `signing-key-${keyId}.pub.pem`);
      const mldsaPubPath = pjoin("governance", `signing-key-${keyId}.mldsa.pub.b64`);
      wfs(pubKeyPath, pubPem);
      wfs(mldsaPubPath, Buffer.from(kp.mlDsaPublicKey).toString("base64") + "\n");
      const envPath = ".env.galerina-signing";
      const envContent = [
        `# Galerina governance signing key — NEVER COMMIT THIS FILE`,
        `# Key ID: ${keyId}`,
        `# Algorithm: ${kp.algorithm} (hybrid Ed25519 + ML-DSA-65, NIST FIPS 204 — #34 post-quantum)`,
        `GALERINA_SIGNING_KEY_ID=${keyId}`,
        `GALERINA_SIGNING_ALGORITHM=${kp.algorithm}`,
        `GALERINA_SIGNING_KEY_CREATED=${new Date().toISOString()}`,
        `GALERINA_SIGNING_PRIVATE_KEY_B64=${Buffer.from(privPem).toString("base64")}`,
        `GALERINA_SIGNING_MLDSA_PRIVATE_KEY_B64=${Buffer.from(kp.mlDsaPrivateKey).toString("base64")}`,
        ``,
      ].join("\n");
      wfs(envPath, envContent, { mode: 0o600 });
      try { chm(envPath, 0o600); } catch { /* Windows / unsupported FS — best-effort */ }
      console.log(`\n✅ Galerina HYBRID (post-quantum) governance signing keypair generated`);
      console.log(`   Algorithm:   ${kp.algorithm}  (Ed25519 + ML-DSA-65, NIST FIPS 204)`);
      console.log(`   Key ID:      ${keyId}`);
      console.log(`   Public keys: ${pubKeyPath}`);
      console.log(`                ${mldsaPubPath}  (safe to commit)`);
      console.log(`   Private keys: ${envPath}      (NEVER COMMIT — keep in OFFLINE custody)`);
      console.log(`\n   #34 offline ceremony: run on an air-gapped host; keep ${envPath} in offline custody.`);
      console.log(`   Runbook: docs/security/galerina-34-offline-key-ceremony-runbook.md\n`);
      process.exit(0);
    }

    // Generate Ed25519 keypair (Stage A — will upgrade to ML-DSA-65 in Stage B)
    const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    // Key ID = first 16 hex chars of random bytes
    const keyId = randomBytes(8).toString("hex");

    // Store public key in governance/ directory (safe to commit)
    mds("governance", { recursive: true });
    const pubKeyPath = pjoin("governance", `signing-key-${keyId}.pub.pem`);
    wfs(pubKeyPath, publicKey);

    // Store private key in .env.galerina-signing (never commit)
    const envPath = ".env.galerina-signing";
    const envContent = [
      `# Galerina governance signing key — NEVER COMMIT THIS FILE`,
      `# Key ID: ${keyId}`,
      `# Algorithm: Ed25519 (Stage A) → ML-DSA-65 NIST FIPS 204 (Stage B)`,
      `GALERINA_SIGNING_KEY_ID=${keyId}`,
      `GALERINA_SIGNING_KEY_CREATED=${new Date().toISOString()}`,
      `GALERINA_SIGNING_PRIVATE_KEY_B64=${Buffer.from(privateKey).toString("base64")}`,
      ``,
    ].join("\n");
    // #175: the private key file must not be group/world-readable. Create it 0o600 and
    // re-enforce on any pre-existing file (writeFileSync's mode only applies on creation).
    wfs(envPath, envContent, { mode: 0o600 });
    try { chm(envPath, 0o600); } catch { /* Windows / unsupported FS — mode is best-effort */ }

    console.log(`\n✅ Galerina governance signing keypair generated`);
    console.log(`   Algorithm:  Ed25519 (Stage A — ML-DSA-65 in Stage B)`);
    console.log(`   Key ID:     ${keyId}`);
    console.log(`   Public key: ${pubKeyPath}  (safe to commit)`);
    console.log(`   Private key: ${envPath}    (NEVER COMMIT — add to .gitignore)`);
    console.log(`\n   Add to .gitignore:`);
    console.log(`     .env.galerina-signing`);
    console.log(`\n   To start signing manifests:`);
    console.log(`     export GALERINA_SIGNING_KEY_ID=${keyId}`);
    console.log(`     source ${envPath}  # or add to your shell env`);
    console.log(`     galerina build <file.fungi>  # will now sign the manifest\n`);

    process.exit(0);
  }

  // ── galerina check --what-if <policyFile> [targetFile]: Shadow Policy Analysis (#71) ─
  // Runs governance verification against a proposed policy WITHOUT applying it.
  // Shows which flows would fail, which effects would be denied, and change class.
  // Exit 0 = policy compatible, Exit 2 = expansion violations
  if (command === "check" && rest[0] === "--what-if" && rest[1]) {
    const policyFile = rest[1];
    const targetFile = rest[2]; // optional: target specific .fungi file

    if (!existsSync(policyFile)) {
      console.error(`❌ Policy file not found: ${policyFile}`);
      process.exit(1);
    }

    console.log(`\n🔍 Shadow Policy Analysis — What-If Mode`);
    console.log(`   Policy:  ${policyFile}`);
    console.log(`   Target:  ${targetFile ?? "all .fungi files in build/"}`);
    console.log(`   Status:  DRY RUN — no changes applied\n`);

    // Read the shadow policy file
    const shadowPolicyContent = readFileSync(policyFile, "utf-8");

    // Parse to extract policy name and permitted_effects
    const policyNameMatch = shadowPolicyContent.match(/policy\s+(\w+)\s*\{/);
    const policyName = policyNameMatch?.[1] ?? "ShadowPolicy";

    // Extract permitted_effects from shadow policy
    const permittedEffectsMatch = shadowPolicyContent.match(/permitted_effects\s*\{([^}]*)\}/s);
    const permittedEffects = permittedEffectsMatch?.[1]
      ?.split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0 && !l.startsWith('//') && !l.startsWith(';'))
      ?? [];

    // Extract enforced_limits from shadow policy
    const enforcedLimitsMatch = shadowPolicyContent.match(/enforced_limits\s*\{([^}]*)\}/s);
    const enforcedLimits = enforcedLimitsMatch?.[1]
      ?.split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0 && !l.startsWith('//') && !l.startsWith(';'))
      ?? [];

    // Find all .fungi files to check
    const fungiFiles = targetFile
      ? [targetFile]
      : readdirSync(".", { recursive: true })
          .filter(f => String(f).endsWith(".fungi") && !String(f).includes("node_modules"))
          .map(f => String(f))
          .slice(0, 20); // cap at 20

    // Analyse each file against the shadow policy
    let violations = 0;
    let warnings = 0;
    let compatible = 0;
    const report = [];

    for (const fungiFile of fungiFiles) {
      if (!existsSync(fungiFile)) continue;
      const src = readUntrustedSource(fungiFile);
      if (src === null) continue; // oversized/unreadable → skip this file in the batch (fail-closed)

      // Extract declared effects from the file
      const effectsMatches = [...src.matchAll(/effects\s*\{([^}]*)\}/sg)];
      const declaredEffects = effectsMatches.flatMap(m =>
        (m[1] ?? "").split('\n')
          .map(l => l.trim())
          .filter(l => l.length > 0 && !l.startsWith('//') && !l.startsWith(';'))
      );

      // Check which effects would be blocked by the shadow policy
      const blockedEffects = declaredEffects.filter(eff => {
        const effName = eff.replace(/^allow\s+/, "").trim();
        // If permitted_effects is empty, all are allowed (no restriction)
        if (permittedEffects.length === 0) return false;
        // Check if the effect is covered by the policy's permitted list
        return !permittedEffects.some(pe => {
          const peName = pe.replace(/^allow\s+/, "").trim();
          return peName === effName || peName === effName.split('.')[0] + '.*';
        });
      });

      if (blockedEffects.length > 0) {
        violations++;
        report.push({
          file: fungiFile,
          status: "❌ VIOLATION",
          blocked: blockedEffects,
          allowed: declaredEffects.filter(e => !blockedEffects.includes(e)),
        });
      } else if (declaredEffects.length > 0) {
        compatible++;
        report.push({ file: fungiFile, status: "✅ compatible", blocked: [], allowed: declaredEffects });
      }
    }

    // Print report
    for (const entry of report) {
      console.log(`  ${entry.status}  ${entry.file}`);
      if (entry.blocked.length > 0) {
        console.log(`    Would block: ${entry.blocked.join(', ')}`);
      }
    }

    // Summary
    const changeClass = violations > 0 ? "TIGHTENING" : "NEUTRAL";
    console.log(`\n─────────────────────────────────────────────────`);
    console.log(`  Shadow Policy: ${policyName}`);
    console.log(`  Change Class:  ${changeClass}`);
    console.log(`  Compatible:    ${compatible} file(s)`);
    console.log(`  Violations:    ${violations} file(s) — would fail under this policy`);
    console.log(`  Warnings:      ${warnings}`);
    console.log(`\n  📋 This is a DRY RUN — policy '${policyName}' has NOT been applied.`);
    console.log(`     To apply: cp ${policyFile} governance/${policyName}.fungi && galerina init-env\n`);

    process.exit(violations > 0 ? 2 : 0);
  }

  // ── galerina budget — show auto assimilation_memory_budget for this machine ──
  if (command === "budget") {
    const totalMB = Math.round(totalmem() / (1024 * 1024));
    const freeMB  = Math.round(freemem()  / (1024 * 1024));
    const autoBudget = computeAutoAssimilationBudgetMB();
    console.log(`\n  🏰 Galerina Assimilation Memory Budget`);
    console.log(`  ─────────────────────────────────────`);
    console.log(`  Total RAM:          ${totalMB} MB`);
    console.log(`  Available RAM:      ${freeMB} MB`);
    console.log(`  Auto budget (20%):  ${Math.round(freeMB * 0.20)} MB (before ceiling)`);
    console.log(`  Resolved budget:    ${autoBudget} MB  ← what 'auto' uses`);
    console.log();
    console.log(`  boot.fungi options:`);
    console.log(`    governance { }                                           → ${autoBudget} MB (omitted = auto)`);
    console.log(`    governance { assimilation_memory_budget: auto }         → ${autoBudget} MB`);
    console.log(`    governance { assimilation_memory_budget: auto max 50MB }→ ${computeAutoAssimilationBudgetMB(50)} MB`);
    console.log(`    governance { assimilation_memory_budget: 100MB }        → 100 MB (explicit)`);
    console.log();
    console.log(`  Ceiling tiers: <4GB RAM → 50MB · 4–16GB → 128MB · >16GB → 256MB\n`);
    process.exit(0);
  }

  // ── galerina border-check — FAIL-CLOSED plugin admission gate ──────────────────
  // SECURITY (2026-06-06): previously this only checked file presence and counted a
  // BLACKLISTED plugin as "clean". A plugin requesting real authority
  // (ai.inference / network.outbound / audit.write) with a placeholder
  // "sha256:pending-…" hash sailed through. The gate now DENIES by default and
  // validates: source-hash format (no pending/placeholder), blacklist state,
  // capability allowlist, resource-limit ranges, governance tier, and schema file.
  if (command === "border-check") {
    console.log("\n  Hardened Border Check");
    console.log("  ─────────────────────────");
    const pluginsDir = "governance/plugins";
    if (!existsSync(pluginsDir)) {
      console.log("  No plugins directory found at governance/plugins/");
      process.exit(0);
    }
    // Capability allow-list (deny anything not on it). B2: the canonical,
    // alias-aware admission vocabulary lives in the compiler (capability-types) —
    // the SAME schema the fusion gate is drift-checked against — so the two
    // admission gates validate against ONE list and can't silently diverge.
    const { isAdmissibleCapability, normalizeCapability } = await import(
      new URL("packages-ts/galerina-core-compiler/dist/capability-types.js", import.meta.url).href
    );
    const CEILINGS = { maxMemoryMB: 4096, maxCpuCycles: 1e10, maxWallMs: 60000 };
    // High-authority (sandbox-escape / secret-reading) capabilities are admissible
    // under the unified vocabulary, but must NEVER be gated like a benign I/O shim:
    // they demand the strictest governance tier (3). Security review 2026-06-21 #1.
    const HIGH_AUTHORITY_CAPS = new Set(["shell.execute", "native.call", "secret.access"]);
    const SHA256 = /^sha256:[0-9a-f]{64}$/;

    function validatePlugin(plugin) {
      const reasons = [];
      const manifestPath = join(pluginsDir, plugin, "manifest.json");
      const schemaPath = join(pluginsDir, plugin, "schemas/data_types.json");
      if (!existsSync(manifestPath)) return ["missing manifest.json"];
      if (!existsSync(schemaPath)) reasons.push("missing schemas/data_types.json");
      let m;
      try { m = JSON.parse(readFileSync(manifestPath, "utf-8")); }
      catch (e) { return [`unparseable manifest.json: ${e.message}`]; }
      try { JSON.parse(readFileSync(schemaPath, "utf-8")); }
      catch { reasons.push("unparseable schemas/data_types.json"); }
      // Source integrity pin — reject placeholders / malformed hashes.
      if (typeof m.sourceHash !== "string" || !SHA256.test(m.sourceHash)) {
        reasons.push(`invalid/placeholder sourceHash: ${JSON.stringify(m.sourceHash)} (must be sha256:<64 hex>)`);
      }
      // Deny-by-default blacklist.
      if (m.blacklisted === true) reasons.push("plugin is blacklisted");
      // Governance tier.
      if (![1, 2, 3].includes(m.governanceTier)) reasons.push(`invalid governanceTier: ${JSON.stringify(m.governanceTier)}`);
      // Capabilities: must be a non-empty array, each on the allow-list.
      if (!Array.isArray(m.capabilities) || m.capabilities.length === 0) {
        reasons.push("capabilities missing or empty");
      } else {
        for (const c of m.capabilities) {
          if (typeof c !== "string" || !isAdmissibleCapability(c)) {
            reasons.push(`unknown/unpermitted capability: ${JSON.stringify(c)}`);
          } else if (HIGH_AUTHORITY_CAPS.has(normalizeCapability(c)) && m.governanceTier !== 3) {
            reasons.push(`high-authority capability ${JSON.stringify(c)} requires governanceTier 3 (got ${JSON.stringify(m.governanceTier)})`);
          }
        }
      }
      // Resource limits within ceilings.
      const rl = m.resourceLimits ?? {};
      for (const k of ["maxMemoryMB", "maxCpuCycles", "maxWallMs"]) {
        const v = rl[k];
        if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > CEILINGS[k])) {
          reasons.push(`resourceLimits.${k} out of range: ${JSON.stringify(v)} (1..${CEILINGS[k]})`);
        }
      }
      return reasons;
    }

    const plugins = readdirSync(pluginsDir);
    let clean = 0, denied = 0;
    for (const plugin of plugins) {
      const reasons = validatePlugin(plugin);
      if (reasons.length === 0) {
        console.log(`  [ADMITTED]  ${plugin}`);
        clean++;
      } else {
        console.log(`  [DENIED]    ${plugin}`);
        for (const r of reasons) console.log(`              ↳ ${r}`);
        denied++;
      }
    }
    console.log(`\n  ${clean} admitted · ${denied} denied\n`);
    process.exit(denied > 0 ? 1 : 0);
  }

  // ── galerina kb-graph — scan ../ZTF-Knowledge-Bases/ cross-reference graph ──────
  if (command === "kb-graph") {
    // #174: pass argv as an array with shell:false — never interpolate user input
    // into a shell string (the prior execSync concatenation was a command-injection sink).
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync(
      process.execPath,
      ["packages-ts/galerina-devtools-kb-graph/dist/cli.js", ...(rest.length ? rest : ["--all"])],
      { stdio: "inherit", cwd: process.cwd(), shell: false }
    );
    process.exit(r.status ?? 0);
  }

  // ── galerina ledger — #146 hash-linked compliance report over audit-egress ────
  if (command === "ledger") {
    // #174-safe: argv array + shell:false, no shell interpolation of user input.
    const { spawnSync } = await import("node:child_process");
    if (!rest[0]) {
      process.stderr.write("Usage: galerina ledger <egress-dir> [--json]\n");
      process.exit(1);
    }
    const r = spawnSync(
      process.execPath,
      ["packages-ts/galerina-devtools-pci/dist/cli.js", "ledger", ...rest],
      { stdio: "inherit", cwd: process.cwd(), shell: false }
    );
    process.exit(r.status ?? 0);
  }

  // ── galerina new — scaffold an opinionated secure governed package (#176) ─────
  if (command === "new") {
    // #174-safe: argv array + shell:false. Delegates to the standalone scaffolder.
    const { spawnSync } = await import("node:child_process");
    if (!rest[0]) {
      process.stderr.write("Usage: galerina new [package|app] <target-dir> [--name <pkg>]\n");
      process.exit(1);
    }
    const r = spawnSync(
      process.execPath,
      ["scripts/galerina-new.mjs", ...rest],
      { stdio: "inherit", cwd: process.cwd(), shell: false }
    );
    process.exit(r.status ?? 0);
  }

  // ── galerina bridge-attest — sign / verify bridge manifests (CF-3/CF-7) ───────
  if (command === "bridge-attest") {
    const tc = await import(new URL("packages-ts/galerina-tower-citizen/dist/index.js", import.meta.url).href);
    const sub = rest[0];
    if (sub === "keygen") {
      const { publicKeyPem, privateKeyPem } = tc.generateAttestationKeypair();
      console.log("# Ed25519 bridge-attestation keypair");
      console.log("# Keep the private key offline; pin the public key in the deployment's attestation policy.\n");
      console.log(publicKeyPem.trim());
      console.log(privateKeyPem.trim());
      process.exit(0);
    }
    if (sub === "hash" && rest[1]) {
      const manifest = JSON.parse(readFileSync(rest[1], "utf8"));
      console.log(tc.attestationHash(manifest));
      process.exit(0);
    }
    if (sub === "sign" && rest[1] && rest[2]) {
      const manifest = JSON.parse(readFileSync(rest[1], "utf8"));
      let privateKeyPem;
      try {
        const { loadGovernanceRevocations, checkBridgePublicKey, publicKeyFromPrivatePem } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
        loadGovernanceRevocations(".");
        privateKeyPem = readFileSync(rest[2], "utf8");
        checkBridgePublicKey(".", publicKeyFromPrivatePem(privateKeyPem));
      } catch (e) {
        console.error(`❌ bridge-attest sign: revocation check refused (${e.message}) — refusing (fail-closed)`);
        process.exit(1);
      }
      const attestation = tc.signManifest(manifest, privateKeyPem);
      console.log(JSON.stringify(attestation, null, 2));
      process.exit(0);
    }
    if (sub === "verify" && rest[1] && rest[2]) {
      // verify <attestation.json> <pubkey.pem> [--keyid <id>]
      // attestation.json = the { manifest, signature } object produced by `sign`.
      const attestation = JSON.parse(readFileSync(rest[1], "utf8"));
      const publicKeyPem = readFileSync(rest[2], "utf8");
      const kidIdx = rest.indexOf("--keyid");
      let signerKeyId;
      if (kidIdx !== -1) {
        signerKeyId = rest[kidIdx + 1];
        // A valueless --keyid must NOT silently disable the revocation gate.
        if (!signerKeyId || signerKeyId.startsWith("--")) {
          console.error("Error: --keyid requires a value (the signer's keyId)");
          process.exit(2);
        }
      }
      const policy = { requireSigned: true, publicKeyPem };
      // Every verification checks a pinned, signed revocation snapshot and binds
      // the key ID to the supplied public key. Omitting --keyid never skips this.
      try {
        if (rest.filter((arg) => arg === "--keyid").length > 1) throw new Error("duplicate --keyid");
        const { checkBridgePublicKey } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
        const checked = checkBridgePublicKey(".", publicKeyPem, signerKeyId);
        policy.signerKeyId = checked.keyId;
        policy.revocationCheck = (k) => checked.gate.isRevoked(k);
      } catch (e) {
        console.error(`❌ bridge-attest verify: revocation registry untrusted or signer refused (${e.message}) — refusing (fail-closed)`);
        process.exit(1);
      }
      const result = tc.verifyAttestation(attestation, policy);
      if (result.ok) {
        console.log(`✅ attestation OK (hash ${result.hash})`);
        process.exit(0);
      }
      console.error(`❌ attestation DENIED: ${result.reason}`);
      process.exit(1);
    }
    console.error("Usage: galerina bridge-attest keygen | hash <manifest.json> | sign <manifest.json> <privkey.pem> | verify <attestation.json> <pubkey.pem> [--keyid <id>]");
    process.exit(2);
  }

  // ── galerina diagnostic — run diagnostic fault-injection benchmark suite ──────
  if (command === "diagnostic") {
    // #174: argv array + shell:false (no shell-string interpolation of user argv).
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync(
      process.execPath,
      ["packages-ts/galerina-devtools-benchmarks/src/diagnostic-runner.mjs", ...rest],
      { stdio: "inherit", cwd: process.cwd(), shell: false }
    );
    process.exit(r.status ?? 0);
  }

  // `fuse` owns its compiler dependency at the hybrid-verifier boundary below.
  // Importing it here first made FUNGI-FUSE-HYBRID-VERIFIER-UNAVAILABLE
  // unreachable: a missing verifier crashed as an unlabelled module-load error
  // before the fail-closed fuse catch could run.
  const m = command === "fuse" ? undefined : productModule;

  // ── //fungi: whole-app refresh helpers (R&D 0045 — `deps --all` and the build auto-refresh) ──────
  // Recursively collect every .fungi source under a root (skipping build/vendor dirs), then run a
  // CROSS-FILE flow analysis so USES/USEDBY/IMPACT span files (a flow called from another file is
  // never mislabelled "safe to delete"). Returns per-file rewrite results; `write:true` persists them.

  // ── signed-package write guard (cascade fix, owner-directed 2026-07-01) ──────
  // A fusable package whose dist/<name>.lmanifest.json carries a REAL signature
  // (object governanceSignature with string keyId + signature — mirrors
  // fuse-loader verifyManifestSignature and scripts/lib/signed-lmanifest.mjs) is
  // owned by the OFFLINE signing ceremony. Dirtying its src (even a generated
  // //fungi: comment) bumps mtimes, the fuse-rebuild hook re-fuses it, and the
  // regenerated manifest is UNSIGNED → the fuse loader fail-closes
  // (FUNGI-FUSE-UNSIGNED). So the comment writer must never write into a signed
  // package. Deny-by-default: an existing-but-unreadable manifest counts as signed.
  const signedPkgCache = new Map();
  const isUnderSignedPackage = (file) => {
    let dir = dirname(file);
    const start = dir;
    if (signedPkgCache.has(start)) return signedPkgCache.get(start);
    let verdict = false;
    for (let hops = 0; hops < 8; hops++) {
      const desc = join(dir, "package.fungi.json");
      if (existsSync(desc)) {
        try {
          const name = JSON.parse(readFileSync(desc, "utf8")).name;
          const manPath = name ? join(dir, "dist", `${name}.lmanifest.json`) : null;
          if (manPath && existsSync(manPath)) {
            const sig = JSON.parse(readFileSync(manPath, "utf8")).governanceSignature;
            verdict = sig !== null && typeof sig === "object" &&
              typeof sig.keyId === "string" && typeof sig.signature === "string" &&
              sig.signature.length > 0 && !sig.signature.startsWith("placeholder");
          }
        } catch { verdict = true; } // unreadable descriptor/manifest → protect
        break;
      }
      const up = dirname(dir);
      if (up === dir) break;
      dir = up;
    }
    signedPkgCache.set(start, verdict);
    return verdict;
  };
  const refreshGeneratedComments = (root, { write }) => {
    const FK = new Set(["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl"]);
    const files = [];
    const sources = new Map();
    let parseErrors = 0;
    for (const f of collectFungiFiles(root)) {
      try {
        const src = readFileSync(f, "utf8");
        const p = m.parseProgram(src, f, { requireVersionHeader: true });
        // Fail-closed: never rewrite a file whose program does not parse cleanly.
        if ((p.diagnostics ?? []).some(d => d.severity === "error")) { parseErrors++; continue; }
        files.push({ file: f, ast: p.ast });
        sources.set(f, src);
      } catch { parseErrors++; }
    }
    const { deps } = m.analyzeProgramFlowDependencies(files);
    const results = [];
    for (const { file, ast } of files) {
      const genMap = new Map();
      for (const child of ast.children ?? []) {
        if (!FK.has(child.kind) || !child.value) continue;
        const d = deps.get(child.value);
        if (d === undefined) continue;
        genMap.set(child.value, [...m.renderDependencyComments(d), ...m.renderComplexityComment(child)]);
      }
      if (genMap.size === 0) continue;
      const before = sources.get(file);
      const after = m.rewriteGeneratedComments(before, genMap);
      const changed = after !== before;
      // `blocked` = would change, but the file lives in a SIGNED fusable package
      // (see guard above) — never written, reported instead.
      const blocked = changed && isUnderSignedPackage(file);
      const fromRoot = relative(resolve(root), resolve(file));
      const escapesRoot = fromRoot.startsWith("..") || isAbsolute(fromRoot);
      if (write && changed && !blocked && !escapesRoot) writeFileSync(file, after);
      results.push({ file, flows: genMap.size, changed, blocked, genMap });
    }
    return { results, parseErrors, parsedCount: files.length };
  };

  // ── Package build mode: `galerina build --package <dir>` (#175, design-doc §11)
  // Compiles a package's /src entry (with its `import ./*.fungi` DAG, #94) into one
  // governed, signed .wasm + .lmanifest written INTO the package's dist/, plus a
  // <name>.fuse.json fusion descriptor — ready to be FUSED into a host App Kernel.
  let packageBuild = null;
  let packageDescriptor = null;
  let fungiFile = rest[0];
  {
    const pkgIdx = command === "build" ? rest.indexOf("--package") : -1;
    if (pkgIdx >= 0) {
      const pkgDir = rest[pkgIdx + 1];
      if (!pkgDir) { console.error("Error: --package requires a directory path"); process.exit(1); }
      const descPath = join(pkgDir, "package.fungi.json");
      if (!existsSync(descPath)) { console.error(`Error: missing package descriptor: ${descPath}`); process.exit(1); }
      try { packageDescriptor = JSON.parse(readFileSync(descPath, "utf8")); }
      catch (e) { console.error(`Error: invalid package.fungi.json — ${e.message}`); process.exit(1); }
      if (!packageDescriptor.name) { console.error('Error: package.fungi.json must declare a "name"'); process.exit(1); }
      if (typeof packageDescriptor.name !== "string"
          || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(packageDescriptor.name)
          || packageDescriptor.name.includes("..")) {
        console.error(`Error: package.fungi.json name '${packageDescriptor.name}' is not an admitted filename`);
        process.exit(1);
      }
      packageBuild = pkgDir;
      const entryRel = packageDescriptor.entry || "src/index.fungi";
      if (typeof entryRel !== "string"
          || entryRel.includes("\0")
          || entryRel.split(/[\\/]/).some((part) => part === "" || part === "." || part === "..")
          || /^[A-Za-z]:/.test(entryRel)
          || entryRel.startsWith("/")
          || entryRel.startsWith("\\")) {
        console.error(`Error: package.fungi.json entry '${entryRel}' is not an admitted package-relative path`);
        process.exit(1);
      }
      fungiFile = join(pkgDir, entryRel);
      const pkgAbs = resolve(pkgDir);
      const entryAbs = resolve(fungiFile);
      const entryFromPkg = relative(pkgAbs, entryAbs);
      if (entryFromPkg.startsWith("..") || isAbsolute(entryFromPkg)) {
        console.error(`Error: package.fungi.json entry escapes the package directory`);
        process.exit(1);
      }
      // ── CG-7 third end (owner-approved 2026-07-02; committed-state refinement
      // 2026-07-10, #21): refuse to locally rebuild a SIGNED fusable package via direct
      // `build --package` when its manifest is a COMMITTED ceremony artifact — git-tracked
      // AND real-signed IN HEAD. The committed dist/<name>.wasm + .lmanifest ARE the signed
      // artifacts, owned by the OFFLINE re-sign ceremony; a local rebuild mints an UNSIGNED
      // manifest → the fuse loader fail-closes (FUNGI-FUSE-UNSIGNED). Protection is decided
      // from GIT, not disk shape (mirrors scripts/lib/signed-lmanifest.mjs
      // isCommittedSignedManifest — keep the two in step):
      //   untracked manifest            → a LOCAL dev artifact (api-protocol-rest's
      //                                   test-regenerated dist) — rebuilds freely
      //   tracked + HEAD real-signed    → refuse (the ceremony's)
      //   tracked + HEAD placeholder    → rebuilds freely (regenerable; e.g. the fuse-demo
      //                                   fixture until its ceremony — a locally minted
      //                                   dev-key manifest sitting over it must NOT refuse)
      //   tracked + HEAD unreadable     → refuse (cannot prove regenerable)
      //   git errors / not a repo       → fall back to the DISK predicate (most-secure
      //                                   default; matches isUnderSignedPackage's stance)
      // `--force` overrides for the deliberate pre-re-sign rebuild
      // (rebuild-fusable-packages forwards it). The rebuild-hook guard + the
      // `signed:fixtures` drift gate cover the automated paths; this closes the
      // DIRECT-invocation path with the SAME predicate they use.
      if (!rest.includes("--force")) {
        const manRel = join("dist", `${packageDescriptor.name}.lmanifest.json`);
        const manRelFwd = manRel.replace(/\\/g, "/");
        let committedFixture;
        const tracked = spawnSync("git", ["ls-files", "--error-unmatch", "--", manRelFwd],
          { cwd: packageBuild, encoding: "utf8", timeout: 15000 });
        if (tracked.status === 1) {
          committedFixture = false;                       // untracked → dev-local
        } else if (tracked.status !== 0) {
          committedFixture = isUnderSignedPackage(fungiFile); // git can't answer → disk floor
        } else {
          // `HEAD:./path` resolves relative to cwd (the package dir).
          const show = spawnSync("git", ["show", `HEAD:./${manRelFwd}`],
            { cwd: packageBuild, encoding: "utf8", timeout: 15000 });
          if (show.status !== 0) {
            committedFixture = true;                      // tracked but no HEAD blob → protect
          } else {
            try {
              const sig = JSON.parse(show.stdout).governanceSignature;
              committedFixture = sig !== null && typeof sig === "object" &&
                typeof sig.keyId === "string" && typeof sig.signature === "string" &&
                sig.signature.length > 0 && !sig.signature.startsWith("placeholder");
            } catch { committedFixture = true; }          // tracked + unparseable → protect
          }
        }
        if (committedFixture) {
          console.error(`⛔ Refusing to locally rebuild SIGNED package "${packageDescriptor.name}" — dist/${packageDescriptor.name}.lmanifest is a git-tracked ceremony-signed artifact (signed in HEAD) owned by the offline re-sign ceremony. A local rebuild would mint an UNSIGNED manifest and the fuse loader would fail-close. Pass --force only if you are deliberately rebuilding ahead of an offline re-sign.`);
          process.exit(1);
        }
      }
    }
  }

  // ── galerina deps --all [dir] [--write] — refresh //fungi: across EVERY .fungi file in the app ──────
  // Cross-file: builds one whole-program flow graph so USES/USEDBY/IMPACT span files. Without
  // --write it prints a per-file preview; with --write it rewrites each file's //fungi: block in place
  // (machine-owned tier, R&D 0045 #3 — touches only //fungi: lines). Default root = the --package dir,
  // else a positional path, else the current directory. Must run BEFORE the single-file read below.
  if (command === "deps" && rest.includes("--all")) {
    const dirArg = rest.find(a => !a.startsWith("--"));
    const root = packageBuild ?? dirArg ?? ".";
    const write = rest.includes("--write");
    const check = rest.includes("--check");
    // --check never writes (even if --write is also passed) — it is the CI staleness GATE.
    const { results, parseErrors, parsedCount } = refreshGeneratedComments(root, { write: write && !check });
    if (check) {
      // A file whose generated block WOULD change is stale (the don't-trust-check rule applied to
      // the tool's own output). Exit non-zero so CI fails when someone forgot to refresh.
      // Signed-package files are excluded from the failure (--write can never fix them — the
      // offline re-sign ceremony owns those artifacts); they are reported instead.
      const stale = results.filter(r => r.changed && !r.blocked);
      for (const r of results) if (r.blocked) console.log(`🔒 ${r.file}: //fungi: stale but src belongs to a SIGNED package (offline ceremony owns it)`);
      for (const r of stale) console.log(`✗ ${r.file}: //fungi: is STALE`);
      if (stale.length > 0) {
        console.log(`\n${stale.length}/${results.length} file(s) have stale //fungi: metadata — run: galerina deps --all --write`);
        process.exit(1);
      }
      console.log(`✓ //fungi: metadata current across ${parsedCount} file(s).`);
      process.exit(0);
    }
    if (write) {
      let changed = 0;
      for (const r of results) {
        if (r.blocked) { console.log(`🔒 ${r.file}: skipped — SIGNED package src is never rewritten (offline ceremony owns it)`); continue; }
        if (r.changed) { changed++; console.log(`✅ ${r.file}: refreshed //fungi: on ${r.flows} flow(s)`); }
      }
      console.log(`\n${changed}/${results.length} file(s) updated across ${parsedCount} parsed file(s)${parseErrors ? `, ${parseErrors} skipped (parse errors)` : ""}.`);
    } else {
      for (const r of results) {
        console.log(`# ${r.file}`);
        for (const [flow, lines] of r.genMap) { console.log(`flow ${flow}`); for (const l of lines) console.log(`  ${l}`); }
      }
      console.log(`\n(${parsedCount} file(s) analysed${parseErrors ? `, ${parseErrors} skipped` : ""}; re-run with --write to apply.)`);
    }
    process.exit(0);
  }

  // ── galerina fuse <dir...> — compose multiple built packages (R&D 0052 Phase A) ─────────────────
  // Host-links a SET of `galerina build --package` outputs: packages can live OUTSIDE the app as
  // separate signed .wasm and be wired at admission. Fail-closed (set-signed, deny-by-default,
  // acyclic). First-party/trusted only (shared memory; isolation is Phase B). Prints the resolved
  // composition; `--invoke <pkg>:<export>` runs an entry. Must run BEFORE the single-file read.
  if (command === "fuse") {
    let allowUnsigned = false, governanceDir, invokeSpec;
    const dirs = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === "--allow-unsigned") allowUnsigned = true;
      else if (a === "--governance-dir") governanceDir = rest[++i];
      else if (a === "--invoke") invokeSpec = rest[++i];
      else if (!a.startsWith("--")) dirs.push(a);
    }
    if (dirs.length === 0) { console.error("Error: galerina fuse needs one or more package directories"); process.exit(1); }
    // RD-0234b Class B(ii): the production posture is fail-secure and OVERRIDES --allow-unsigned.
    // Admitting an unsigned package into a production fuse would defeat signed-admission entirely, so the
    // flag is REFUSED (not silently ignored) unless GALERINA_PROFILE explicitly selects development or test.
    // (Previously the posture-derived requireSignature override was dead code — an unsigned package was
    // admitted even under the production profile.)
    if (allowUnsigned) {
      const { resolveSigningProfileWarned } = await import("./governance/profile.mjs");
      if (resolveSigningProfileWarned().profile === "production") {
        console.error("❌ FUNGI-FUSE-UNSIGNED-DENIED: --allow-unsigned is refused under GALERINA_PROFILE=production (fail-secure) — a production fuse requires every package to carry a valid signed .lmanifest. Remove --allow-unsigned, or build+sign the package first.");
        process.exit(1);
      }
    }
    const ak = await import(new URL("packages-ts/galerina-framework-app-kernel/dist/index.js", import.meta.url).href);
    try {
      const opts = { allowUnsigned, warn: (msg) => console.warn(`  ⚠ ${msg}`) };
      if (governanceDir) opts.governanceDir = governanceDir;
      // AUDIT FIX (fail-closed revocation): the runtime fuse gate must refuse a validly-signed but
      // REVOKED key (the revoked key's public key is shipped in-repo). Inject a registry-backed check;
      // an untrustworthy/tampered revocation registry fails the whole fuse closed.
      try {
        const { loadGovernanceRevocations } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
        const { resolveSigningProfileWarned } = await import("./governance/profile.mjs");
        const productionFuse = resolveSigningProfileWarned().profile === "production";
        const snapshot = loadGovernanceRevocations(".");
        if (productionFuse) opts.requireSignature = true;
        opts.revocationCheck = (keyId) => snapshot.isRevoked(keyId);
      } catch (e) {
        console.error(`❌ FUNGI-FUSE-REVOCATION-UNTRUSTED: ${e.message} — refusing to fuse (fail-closed)`);
        process.exit(1);
      }
      // #49 (H3/H4) — verify a HYBRID (Ed25519+ML-DSA-65) .lmanifest signature AT LOAD. The kernel stays
      // PQ-crypto-free; inject the compiler's production verifier (reuses makeManifestEnvelope +
      // verifyGovernanceSignatureHybrid, proofgraph context, base64url). Fail-closed / NO PQ downgrade —
      // a missing/malformed ML-DSA key for a v2 manifest is a hard deny. Classical Ed25519 manifests unaffected.
      try {
        const cc = await import(new URL("packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
        opts.hybridVerifier = cc.makeLmanifestHybridVerifier();
      } catch (e) {
        console.error(`❌ FUNGI-FUSE-HYBRID-VERIFIER-UNAVAILABLE: ${e.message} — refusing to fuse (fail-closed)`);
        process.exit(1);
      }
      const components = await ak.fusePackages(dirs, opts);
      console.log(`✅ Fused ${components.size} package(s) (host-linked, first-party):`);
      for (const [name, c] of components) {
        console.log(`   - ${name}  seam=${c.seam ?? "—"}  capabilities=[${[...c.capabilities].join(", ")}]`);
      }
      if (invokeSpec) {
        const [pkg, exp] = invokeSpec.split(":");
        const comp = components.get(pkg);
        if (!comp) { console.error(`Error: no fused package named '${pkg}' (have: ${[...components.keys()].join(", ")})`); process.exit(1); }
        console.log(`   invoke ${pkg}:${exp} → ${comp.invoke(exp)}`);
      }
      process.exit(0);
    } catch (e) {
      console.error(`❌ ${e.message}`); // fail-closed FUNGI-FUSE-* codes
      process.exit(1);
    }
  }

  if (!fungiFile) { console.error("Error: no .fungi file specified"); process.exit(1); }

  const source = readUntrustedSource(fungiFile);
  if (source === null) process.exit(1); // fail-closed: oversized/unreadable .fungi rejected before parse

  // ── `.gate` routes to the v3 circuit frontend, never to parseProgram (GD-024) ──
  // Without this the `.fungi` parser saw every file regardless of extension, so a
  // valid v3 circuit was refused with FUNGI-SYNTAX-015 ("missing @version header")
  // on a file whose header is correct for its OWN language, then a cascade of
  // FUNGI-PARSE-001 on its `#` comments. It failed closed but named the wrong
  // language — a true refusal that tells the author nothing.
  //
  // The dispatch rule is fail-closed: try ONE frontend, never both. A `.gate`
  // file yields no flows, no GIR and no signing here — FUNGI-GATELANG-002 keeps
  // production withheld until the sound compile-time backstop is wired.
  if (fungiFile.endsWith(".gate")) {
    // A `gate.registry.json` beside the circuit (or in an ancestor) supplies the
    // component contracts, so resolution and liveness run. With none, the check
    // establishes SHAPE only. Discovery uses the compiler package's exported
    // helper rather than a second copy — GD-024 was the cost of two entry points
    // drifting apart, and duplicating this walk would invite the same fault.
    const dispatched = m.dispatchGateSource(source, fungiFile, {
      ...(m.findGateRegistry?.(fungiFile) ?? {}),
    });
    const gateErrors = dispatched.diagnostics.filter(d => d.severity === "error");
    for (const d of dispatched.diagnostics) {
      const where = d.location ? `:${d.location.line}:${d.location.column}` : "";
      const mark = d.severity === "error" ? "❌" : d.severity === "warning" ? "⚠️ " : "ℹ️ ";
      console.error(`${mark} ${d.code}: ${fungiFile}${where}: ${d.message}`);
    }
    if (gateErrors.length === 0) console.log(`✅ ${fungiFile}: 0 errors`);
    process.exit(gateErrors.length === 0 ? 0 : 1);
  }

  const parsed = m.parseProgram(source, fungiFile, { requireVersionHeader: true });
  const errors = (parsed.diagnostics ?? []).filter(d => d.severity === "error");

  // ── galerina infer — run a governed AI inference from a flow's ai {} contract ──
  // The Governed Inference Tower seam: reads the flow's `ai {}` block (approved
  // models, governance tier, call budget), builds the Hybrid Inference Engine
  // (Brain) wired to the BitNet CPU bridge (Brawn) from galerina-ext-bridge-cpp,
  // runs one governed inference, prints the receipt and writes the audit ledger.
  if (command === "infer") {
    const flag = (name, def) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : def; };
    const flowName = flag("--invoke", parsed.flows[0]?.name);
    const prompt = flag("--prompt", "Summarise the input document under governance.");
    let model = flag("--model", undefined);

    // Extract the `ai {}` contract sub-block for the target flow from the AST.
    const extractAiBlock = (ast, targetFlow) => {
      const out = { approvedModels: undefined, governanceTier: undefined, maxModelCalls: undefined, maxTokenCost: undefined };
      const flow = (ast.children ?? []).find(c => /FlowDecl$/.test(c.kind ?? "") && c.value === targetFlow)
        ?? (ast.children ?? []).find(c => /FlowDecl$/.test(c.kind ?? ""));
      if (!flow) return out;
      const contract = (flow.children ?? []).find(c => c.kind === "contractDecl");
      if (!contract) return out;
      const aiBlock = (contract.children ?? []).find(c => c.value === "ai:block");
      if (!aiBlock) return out;
      for (const child of aiBlock.children ?? []) {
        const v = String(child.value ?? "");
        if (v === "approved_models:block") {
          const models = (child.children ?? [])
            .flatMap(d => String(d.value ?? "").replace(/^decl:/, "").split(/\s+/))
            .filter(Boolean);
          if (models.length) out.approvedModels = models;
        } else if (v.startsWith("decl:")) {
          const body = v.replace(/^decl:/, "").split(";;")[0].trim(); // drop trailing govComment
          const [key, ...vals] = body.split(/\s+/);
          if (key === "governance_tier") {
            const t = parseInt(String(vals[0] ?? "").replace(/[^0-9]/g, ""), 10);
            if (t >= 1 && t <= 3) out.governanceTier = t;
          } else if (key === "max_model_calls") {
            const n = parseInt(vals[0] ?? "", 10);
            if (Number.isFinite(n)) out.maxModelCalls = n;
          } else if (key === "max_token_cost") {
            out.maxTokenCost = vals.join("").replace(/\s+/g, "");
          }
        }
      }
      return out;
    };

    const ai = extractAiBlock(parsed.ast, flowName);
    if (!model && ai.approvedModels?.length) model = ai.approvedModels[0];
    const tier = ai.governanceTier ?? 1;

    // Brain (engine) + Brawn (cpp BitNet bridge registry).
    const tc = await import(new URL("packages-ts/galerina-tower-citizen/dist/index.js", import.meta.url).href);
    let registry;
    try {
      const cpp = await import(new URL("packages-ts/galerina-ext-bridge-cpp/dist/index.js", import.meta.url).href);
      registry = cpp.createCppBridgeRegistry();
    } catch { registry = undefined; } // fall back to the in-package stub registry

    const engine = tc.createHybridEngine({
      governanceTier: tier,
      airGapped: tier === 1,
      ...(registry ? { bridges: registry } : {}),
      governance: {
        ...(ai.approvedModels ? { approvedModels: ai.approvedModels } : {}),
        ...(ai.maxModelCalls !== undefined ? { maxModelCalls: ai.maxModelCalls } : {}),
      },
    });

    const correlationId = `INFER-${flowName}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const receipt = await engine.infer({ prompt, correlationId, ...(model ? { model } : {}) });

    console.log(`\n  Governed Inference — ${flowName}  (${fungiFile})`);
    console.log("  ─────────────────────────────────────────────");
    console.log(`  governance_tier:   tier-${tier} ${tier === 1 ? "(air-gapped CPU · BitNet ternary)" : tier === 2 ? "(cloud)" : "(Blackwell GPU)"}`);
    console.log(`  approved_models:   ${ai.approvedModels ? ai.approvedModels.join(", ") : "(unrestricted)"}`);
    console.log(`  model invoked:     ${model ?? "(none specified)"}`);
    console.log(`  max_model_calls:   ${ai.maxModelCalls ?? "(unbounded)"}`);
    if (ai.maxTokenCost) console.log(`  max_token_cost:    ${ai.maxTokenCost}`);
    console.log("  ─────────────────────────────────────────────");
    if (receipt.trapFired) {
      console.log(`  ❌ TRAP: ${receipt.trapCode} — inference denied at the governance boundary (no compute ran)`);
    } else {
      console.log(`  ✅ ${receipt.text}`);
      console.log(`  engines blended:   ${receipt.enginesBlended.join(" + ")}`);
      console.log(`  bridges executed:  ${receipt.bridgesUsed.join(", ") || "(host-native only)"}`);
      console.log(`  executed natively: ${receipt.executedNatively} ${receipt.executedNatively ? "" : "(deterministic simulator — native addon not compiled)"}`);
      console.log(`  ternary checksum:  ${receipt.ternaryChecksum}  (bit-identical across CPU/GPU/photonic)`);
      console.log(`  avg bits/weight:   ${receipt.avgBitsPerWeight}`);
      console.log(`  latency:           ${receipt.latencyMs}ms`);
    }

    // Append-only audit ledger (one JSONL per inference, like the tower-log journal).
    try {
      const events = engine.getAudit().query({ correlationId });
      mkdirSync("build/tower-logs", { recursive: true });
      const ledgerPath = `build/tower-logs/infer-${correlationId}.jsonl`;
      writeFileSync(ledgerPath, events.map(e => JSON.stringify(e)).join("\n") + "\n");
      console.log(`  audit ledger:      ${ledgerPath} (${events.length} events)\n`);
    } catch { /* non-fatal */ }

    process.exit(receipt.trapFired ? 1 : 0);
  }

  // ── galerina deps — graph the app's flow→flow call graph (R&D 0045 //@ vocabulary) ──────────────
  // Read-only. Prints, per flow, the generated //@USES (upstream callees) / //@USEDBY (downstream
  // "dependants") / //@IMPACT (transitive blast-radius; 0 = safe to delete) comment lines. Does NOT
  // modify source — the source-writer (inject the //@ lines into the file) is a later phase. Scope
  // to one flow with `--flow <name>`.
  if (command === "deps") {
    if (errors.length > 0) {
      errors.forEach(d => console.log(`❌ ${d.code}: ${d.message}`));
      process.exit(1);
    }
    const depMap = m.analyzeFlowDependencies(parsed.ast);
    const FK = new Set(["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl"]);
    const flowNodeByName = new Map();
    for (const child of parsed.ast.children ?? []) {
      if (FK.has(child.kind) && child.value) flowNodeByName.set(child.value, child);
    }
    const flagIdx = rest.indexOf("--flow");
    const only = flagIdx >= 0 ? rest[flagIdx + 1] : undefined;
    if (only !== undefined && !depMap.has(only)) {
      console.error(`Error: no flow named '${only}' in ${fungiFile}`);
      process.exit(1);
    }
    const names = only !== undefined ? [only] : [...depMap.keys()];

    // Build the generated //fungi: lines per flow (USES/USEDBY/IMPACT + COMPLEXITY).
    const genLines = new Map();
    for (const name of names) {
      const d = depMap.get(name);
      if (d === undefined) continue;
      const lines = [...m.renderDependencyComments(d)];
      const node = flowNodeByName.get(name);
      if (node !== undefined) lines.push(...m.renderComplexityComment(node));
      genLines.set(name, lines);
    }

    // ── --write: silently overwrite the //fungi: block above each flow IN THE SOURCE (R&D 0045 #3) ──
    // Touches ONLY //fungi: lines — removes the old contiguous //fungi: block immediately above each flow
    // declaration and inserts the fresh block; never modifies a human // line, a contract, or any code.
    // Processes bottom-up so line indices stay valid. Fail-closed: parse errors already exited above.
    if (rest.includes("--write")) {
      const out = m.rewriteGeneratedComments(source, genLines);
      if (out !== source) {
        writeFileSync(fungiFile, out);
        console.log(`✅ ${fungiFile}: refreshed //fungi: metadata on ${genLines.size} flow(s)`);
      } else {
        console.log(`✓ ${fungiFile}: //fungi: metadata already current (${genLines.size} flow(s))`);
      }
      process.exit(0);
    }

    if (names.length === 0) console.log(`(${fungiFile}: no flows)`);
    for (const name of names) {
      const lines = genLines.get(name);
      if (lines === undefined) continue;
      console.log(`flow ${name}`);
      for (const line of lines) console.log(`  ${line}`);
    }
    process.exit(0);
  }

  if (command === "check") {
    // Read-only production-strength diagnostics. This runs the same strict
    // effect/tier/value-state rules as a production build without emitting
    // WASM, manifests, signatures, or any build artifacts.
    const strictGovernance = rest.includes("--strict-governance");
    const fx = strictGovernance
      ? m.checkEffects(parsed.flows, parsed.ast, "production", true)
      : m.checkEffects(parsed.flows, parsed.ast);
    const gov = m.verifyGovernance(parsed.ast, parsed.flows, fx, "production");
    // Surface the dev/check-mode tier-floor + boundary-input WARNINGS (FUNGI-TIER-001 / FUNGI-VALUESTATE-008)
    // so a tester sees the obligation here, before a production build escalates the SAME finding to a
    // fail-closed error. The floor scan always runs; only its severity is gated on the production profile,
    // so in `check` these arrive as warnings — display-only, they do not fail the check.
    const tierWarnings = fx.flatMap(r => (r.diagnostics ?? []).filter(
      d => d.code === "FUNGI-TIER-001" && d.severity !== "error"));
    // P2 (threat-model): FUNGI-EFFECT-003 (an effectful op in a PURE flow — a zero-trust boundary breach)
    // and FUNGI-STDLIB-002 (deny-by-default unrecognized effectful method) are integrity invariants the
    // PRODUCTION build already rejects. `check` (all modes) surfaced NEITHER — it took only FUNGI-TIER-001
    // from `fx` and the exit predicate ignored fx entirely — so a pure-flow effect breach or a
    // deny-by-default escape printed "0 errors" EXIT=0. Surface them and FAIL CLOSED in ALL modes.
    // (Deliberately narrow: the broader undeclared-effect class EFFECT-001/STDLIB-001 stays dev-advisory.)
    // FUNGI-EFFECT-006 (deny-only effect, 2026-07-02) joins the always-fail-closed set:
    // a deny-only name is never grantable at ANY profile, so even dev/check refuse.
    const INTEGRITY_EFFECT_CODES = new Set(["FUNGI-EFFECT-003", "FUNGI-STDLIB-002", "FUNGI-EFFECT-006"]);
    const integrityEffectErrors = fx.flatMap(r => (r.diagnostics ?? []).filter(
      d => d.severity === "error" && INTEGRITY_EFFECT_CODES.has(d.code)));
    const strictGovernanceEffectDiagnostics = strictGovernance
      ? fx.flatMap(r => (r.diagnostics ?? []).filter(
        d => !INTEGRITY_EFFECT_CODES.has(d.code)))
      : [];
    const strictGovernanceEffectErrors = strictGovernanceEffectDiagnostics.filter(
      d => d.severity === "error");
    // Run the value-state checker ONCE and surface ALL of its ERROR-severity diagnostics, not just the
    // migration-grade FUNGI-VALUESTATE-008 boundary warning. The old code filtered to VALUESTATE-008 ALONE,
    // so a fail-closed value-state ERROR — e.g. FUNGI-NUMERIC-001 for a still-gated 64-bit width (UInt64)
    // the WASM backend would silently truncate — was discarded and `check` printed "0 errors" on a file the
    // production build rejects (the verified hole). These errors are UNCONDITIONAL (not mode-gated), so they
    // also drive the exit code below; VALUESTATE-008 stays a dev/check WARNING and remains display-only.
    const vsDiags = strictGovernance
      ? (m.checkValueStates(parsed.ast, "production").diagnostics ?? [])
      : (m.checkValueStates(parsed.ast).diagnostics ?? []);
    const valueStateErrors = vsDiags.filter(d => d.severity === "error");
    const boundaryWarnings = vsDiags.filter(d => d.code === "FUNGI-VALUESTATE-008" && d.severity !== "error");
    // Finding-(ii) closure (2026-07-10): `check` never ran the TYPE-CHECKER, so a file could be
    // check-clean yet REJECTED fail-closed at `run --governed` on FUNGI-TYPE-* (runtime.fungi was
    // the repro). Surface type ERRORS here in every mode so the divergence is visible at check
    // time. Exit behavior follows the house staged-enforcement pattern (lint-conventions --soft
    // precedent): an unconditional flip would red ~150 repo files including the DELIBERATE
    // negative examples under docs/examples, so hard-fail is opt-in via --strict-types while the
    // baseline burns down. The self-hosted corpus is 8/8 type-clean and must stay so.
    const strictTypes = rest.includes("--strict-types");
    const allTypeErrors = (m.checkTypes(parsed.ast).diagnostics ?? []).filter(d => d.severity === "error");
    // Governance diagnostics are already displayed below, but the exit predicate
    // historically omitted them. That made an error such as
    // FUNGI-SUBSTRATE-001 print with a red marker and still return success.
    const governanceErrors = (gov.diagnostics ?? []).filter(
      d => d.severity === "error",
    );
    // Event declarations are part of the program authority graph. An emit with
    // no admitted declaration must never disappear between the library checker
    // and the root CLI surface.
    const eventDiagnostics = m.checkEvents(parsed.ast).diagnostics ?? [];
    const eventErrors = eventDiagnostics.filter(d => d.severity === "error");
    // The SECURITY type-codes (S1/S2 — non-Bool condition, ordered-comparison-on-Verdict) are fail-OPEN
    // holes, never advisory: they fail closed in EVERY mode (mirrors integrityEffectErrors). The REST of
    // the type-error class stays dev-advisory unless --strict-types (the ~150-baseline reason below).
    const securityTypeErrors = allTypeErrors.filter(d => SECURITY_TYPE_CODES.has(d.code));
    // MEM-R30b: Int/Int32 alias pairs are one type (dropped); integer-width NARROWING pairs are lifted out
    // of the advisory class and reported as fail-closed FUNGI-INT-NARROW-001 in EVERY mode (like the security codes).
    const typeErrors = withoutIntegerWidthHandled(allTypeErrors.filter(d => !SECURITY_TYPE_CODES.has(d.code)));
    const narrowingTypeErrors = integerNarrowingDiagnostics(allTypeErrors);
    // Advisory in plain check: type errors must NOT suppress the ✅ clean line — they are a separate
    // NOTE below it. Otherwise every one of the ~150 baseline files with an unmigrated type error (or a
    // checkTypeRef false positive) loses its ✅, and the canonical clean example verifyPassword.fungi —
    // which trips two false positives on Brand<String,"tag"> + enum — reads as failing. Only
    // --strict-types folds them into the hard, ✅-suppressing, exit-failing set. The security carve-out
    // above is ALWAYS folded (no --strict-types gate) — a fail-open must fail closed at plain check too.
    const dupFlowErrors = duplicateFlowDiagnostics(parsed.flows);
    const exitIssues = [];
    if (strictGovernance && strictTypes) {
      const policy = await strictExitPolicy(m);
      if (!policy.ok) {
        console.error("FUNGI-EXIT-POLICY: Strict exit policy unavailable or changed [UNKNOWN, exit -1]");
        return process.exit(1);
      }
      const canonical = realpathSync.native(fungiFile);
      exitIssues.push(...inspectExits(parsed.ast, m.lex(source, fungiFile).tokens, policy.rules, canonical));
      if (!errors.length && !exitIssues.length && !typeErrors.length) {
        const { gir } = m.emitGIR(parsed.ast, parsed.flows, fx);
        const lowered = m.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
        const strings = typeof m.getInternedStrings === "function" ? m.getInternedStrings() : [];
        const layouts = typeof m.buildWATRecordLayouts === "function" ? m.buildWATRecordLayouts(parsed.ast) : new Map();
        const inspected = inspectLowering(parsed.ast, lowered.functions, policy.rules, strings, layouts, canonical);
        exitIssues.push(...inspected.issues);
        if (inspected.withheld.length) {
          console.error("Unsupported executable bodies withheld [UNKNOWN, exit -1]", inspected.withheld);
        }
      }
    }
    const allDiags = [...exitIssues, ...dupFlowErrors, ...errors, ...gov.diagnostics, ...eventDiagnostics, ...tierWarnings, ...valueStateErrors, ...boundaryWarnings, ...integrityEffectErrors, ...strictGovernanceEffectDiagnostics, ...securityTypeErrors, ...narrowingTypeErrors, ...(strictTypes ? typeErrors : [])];
    if (allDiags.length === 0) {
      // We're building the language — distinguish "compiled real content" from "found nothing". A clean
      // parse with ZERO top-level declarations (an empty or comment-only file) must NOT report a blanket
      // ✅, which reads as a successful compile when nothing was actually compiled. `parsed.ast.children`
      // is the list of top-level decls (secureFlowDecl / policyDecl / typeDecl / …) — empty ⇒ no content.
      const declCount = (parsed.ast?.children ?? []).length;
      const flowCount = parsed.flows?.length ?? 0;
      if (declCount === 0) {
        console.log(`ℹ️  ${fungiFile}: parsed OK, but found NO flows or declarations — nothing to compile (an empty or comment-only file?).`);
      } else {
        console.log(`✅ ${fungiFile}: 0 errors, 0 governance warnings (${flowCount} flow(s), ${declCount} top-level declaration(s))`);
      }
    } else {
      allDiags.forEach(d => console.log(`${d.severity === "error" ? "❌" : "⚠️"} ${d.code}: ${d.message}`));
    }
    // Advisory NOTE — printed AFTER the ✅/diagnostics in plain mode (a COUNT, not the full list, to keep
    // clean output readable) so the check↔governed divergence stays visible without suppressing ✅.
    // --strict-types instead surfaces each as ❌ above and exits non-zero.
    // LABEL accuracy (R&D bridge 0167 + MEASURED corpus-wide): `typeErrors` is the WHOLE checkTypes
    // error output MINUS the extracted SECURITY_TYPE_CODES — so it is NOT only FUNGI-TYPE-* (it also
    // carries FUNGI-NAME-* / FUNGI-HALLMARK-* etc.). The note formerly said "FUNGI-TYPE-*", which
    // mislabeled those; say "advisory diagnostic(s)" so a hidden non-TYPE code is never disguised.
    if (!strictTypes && typeErrors.length > 0) {
      console.log(`ℹ️  +${typeErrors.length} advisory diagnostic(s) (not counted in plain check; they FAIL a governed run — run 'galerina check ${fungiFile} --strict-types' to see + enforce).`);
    }

    // ── --diff flag: show change class vs HEAD~1 before pushing (#64) ─────────
    // Lets developers see governance impact before git push. Equivalent to running
    // `galerina diff HEAD~1` but scoped to a single file.
    if (rest.includes("--diff")) {
      try {
        const { spawnSync } = await import("node:child_process");
        const { diffGovernance, renderGovernanceDiff } = await import(
          new URL("packages-ts/galerina-core-compiler/dist/governance-diff.js", import.meta.url).href
        );
        // Get the HEAD~1 version of this file from git
        const gitResult = spawnSync("git", ["show", `HEAD~1:${fungiFile}`],
          { encoding: "utf8", cwd: process.cwd() });
        if (gitResult.status === 0) {
          const prevSource = gitResult.stdout;
          const prevParsed = m.parseProgram(prevSource, fungiFile);
          const diff = diffGovernance(prevParsed.flows, parsed.flows);
          console.log("\n── Governance diff (HEAD~1 → current) ──");
          console.log(renderGovernanceDiff(diff));
          if (diff.changeClass === "expansion") {
            console.log("⚠️  EXPANSION — 2 reviewers required (security/governance owner)");
          } else if (diff.changeClass === "experimental") {
            console.log("🔴 EXPERIMENTAL — architecture review required");
          } else {
            console.log(`✅ Change class: ${diff.changeClass.toUpperCase()}`);
          }
        } else {
          console.log("\n── Governance diff: no HEAD~1 version found (new file)");
        }
      } catch { /* non-fatal */ }
    }

    // Exit non-zero on parse errors OR fail-closed value-state errors (e.g. FUNGI-NUMERIC-001 for a
    // still-gated width) — these are unconditional correctness failures the build/run path also rejects.
    // Tier/boundary findings stay display-only WARNINGS in check mode and do NOT affect the exit code.
    process.exit(exitIssues.length > 0 || dupFlowErrors.length > 0 || errors.length > 0 || valueStateErrors.length > 0 || integrityEffectErrors.length > 0
      || strictGovernanceEffectErrors.length > 0
      || governanceErrors.length > 0 || eventErrors.length > 0 || securityTypeErrors.length > 0 || narrowingTypeErrors.length > 0
      || (strictTypes && typeErrors.length > 0) ? 1 : 0);
  }

  // ── galerina generate tests <file.fungi> [--tap] — contract-driven test obligations (0016) ──
  // Derives the fail-closed test obligations a flow's contract implies, across all five
  // generator dimensions (fault-injection / effect-egress / capability-denial / boundary /
  // substrate-violation), from the flow GIR. --tap prints a TAP plan for the fault dimension.
  // (The internal "generate tests" token is set by the argv normalization at the top of main().)
  if (command === "generate tests") {
    const fx = m.checkEffects(parsed.flows, parsed.ast);
    const gir = m.emitGIR(parsed.ast, parsed.flows, fx).gir;
    const suite = m.generateContractTestSuite(gir.flows);
    const dims = [
      ["fault-injection",     suite.faultInjection],
      ["effect-egress",       suite.effectEgress],
      ["capability-denial",   suite.capabilityDenial],
      ["boundary/fuzz",       suite.boundary],
      ["substrate-violation", suite.substrateViolation],
    ];
    const total = dims.reduce((n, [, c]) => n + c.length, 0);
    console.log(`\n🧪 Contract-driven test obligations — ${fungiFile}`);
    console.log(`   ${total} obligation(s) across ${gir.flows.length} flow(s) · 5 dimensions`);
    for (const [name, cases] of dims) {
      console.log(`\n── ${name} (${cases.length}) ──`);
      for (const c of cases) console.log(`  • ${c.id}\n      ${c.assertion}`);
    }
    if (rest.includes("--tap")) {
      console.log("\n" + m.renderFaultInjectionTAP(suite.faultInjection));
    }
    process.exit(0);
  }

  // ── galerina manifest-to-dot — export manifest DAG as Graphviz DOT ────────────
  if (command === "manifest-to-dot") {
    const name = basename(fungiFile, ".fungi");
    const manifestPath = `build/${name}.lmanifest`;
    if (!existsSync(manifestPath)) {
      console.error(`❌ No manifest at ${manifestPath}. Run 'galerina build ${fungiFile}' first.`);
      process.exit(1);
    }
    try {
      const { decodeCBOR } = await import(
        new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
      );
      const manifestBytes = new Uint8Array(readFileSync(manifestPath));
      const { value: manifest } = decodeCBOR(manifestBytes);
      const EFFECT_BIT_NAMES = { 0:"network.outbound", 1:"storage.write", 2:"secret.access", 3:"audit.write", 4:"database.write", 5:"ai.inference", 6:"shell.execute", 7:"native.call" };
      const allowedMask = manifest.policyResolutionDag?.allowedEffects ?? 0;
      const deniedMask  = manifest.policyResolutionDag?.deniedEffects  ?? 0;
      let dot = `digraph "${name}_manifest" {\n`;
      dot += `  graph [label="${name}.lmanifest — PolicyResolutionDAG\\nallowed=${allowedMask.toString(2).padStart(8,"0")} denied=${deniedMask.toString(2).padStart(8,"0")}" fontsize=12 labelloc=t]\n`;
      dot += `  node [shape=box fontname="Courier" fontsize=10]\n  rankdir=LR\n\n`;
      // Capability nodes
      for (let bit = 0; bit <= 7; bit++) {
        const effName = EFFECT_BIT_NAMES[bit];
        const allowed = (allowedMask >> bit) & 1;
        const denied  = (deniedMask  >> bit) & 1;
        const color = denied ? "lightcoral" : allowed ? "lightgreen" : "lightgray";
        dot += `  cap_${bit} [label="${effName}\\nbit${bit}${allowed?" ✓":denied?" ✗":" —"}" style=filled fillcolor=${color}]\n`;
      }
      // Flow nodes
      dot += `\n`;
      for (const ob of manifest.proofObligations ?? []) {
        const fid = (ob.flowName ?? "f").replace(/[^a-zA-Z0-9_]/g, "_");
        const desc = ob.description ?? "";
        const em = desc.match(/effects \[([^\]]*)\]/);
        const effs = em ? em[1].split(",").map(e=>e.trim()).filter(Boolean) : [];
        const isNet = effs.some(e=>e.startsWith("network"));
        const isMut = effs.some(e=>e.includes(".write")||e.includes(".mutate"));
        const col = isNet?"lightcoral":isMut?"lightyellow":"lightblue";
        dot += `  f_${fid} [label="${ob.flowName}\\n${effs.length} effect(s)" style=filled fillcolor=${col}]\n`;
        for (const eff of effs) {
          for (let bit=0; bit<=7; bit++) {
            if (EFFECT_BIT_NAMES[bit]===eff || eff.startsWith((EFFECT_BIT_NAMES[bit]??"").split(".")[0])) {
              dot += `  f_${fid} -> cap_${bit} [color=gray]\n`;
            }
          }
        }
      }
      // Topology nodes
      dot += `\n  dag_valid [label="dag_edge_valid\\nbit 8\\n(Topology FIRST)" style=filled fillcolor=gold shape=diamond]\n`;
      dot += `  quarantine [label="quarantine_engaged\\nbit 30" style=filled fillcolor=orange]\n`;
      dot += `  emergency_node [label="emergency_mode\\nbit 31" style=filled fillcolor=red fontcolor=white]\n`;
      dot += `  dag_valid -> quarantine [style=dashed label="violation"]\n`;
      dot += `  quarantine -> emergency_node [style=dashed label="escalate"]\n`;
      dot += `}\n`;
      const dotPath = `build/${name}.dot`;
      writeFileSync(dotPath, dot);
      console.log(`✅ ${dotPath} written`);
      console.log(`\nRender: dot -Tsvg ${dotPath} > build/${name}.svg`);
      console.log(`Colours: 🔴 network | 🟡 mutation | 🔵 pure | 🟢 allowed cap | ⬜ inactive cap`);
    } catch (e) { console.error(`❌ DOT generation failed: ${e.message}`); process.exit(1); }
    return;
  }

  // ── galerina verify — DRCM Phase 3 admission gate (#37) ──────────────────────
  // Verifies the .lmanifest for a compiled .fungi file:
  //   1. Checks the manifest exists (build/<name>.lmanifest)
  //   2. Decodes the binary CBOR manifest
  //   3. Computes SHA-256 of the source and compares to manifest.sourceHash
  //   4. Verifies CBOR round-trip (canonical encoding)
  //
  // FUNGI-MANIFEST-TAMPER: sourceHash mismatch — binary may have been modified
  // FUNGI-MANIFEST-MISSING: no .lmanifest found for this source file
  // ── galerina budget ─────────────────────────────────────────────────────────
  // Shows the auto-computed assimilation_memory_budget for this machine.
  // Helps developers understand what boot.fungi `auto` will resolve to.
  if (command === "budget") {
    const totalMB = Math.round(totalmem() / (1024 * 1024));
    const freeMB  = Math.round(freemem()  / (1024 * 1024));
    const autoBudget = computeAutoAssimilationBudgetMB();

    console.log(`\n  🏰 Galerina Assimilation Memory Budget`);
    console.log(`  ─────────────────────────────────────`);
    console.log(`  Total RAM:          ${totalMB} MB`);
    console.log(`  Available RAM:      ${freeMB} MB`);
    console.log(`  Auto budget (20%):  ${Math.round(freeMB * 0.20)} MB (before ceiling)`);
    console.log(`  Resolved budget:    ${autoBudget} MB  ← what 'auto' uses`);
    console.log();
    console.log(`  boot.fungi options:`);
    console.log(`    governance { assimilation_memory_budget: auto }        → ${autoBudget} MB`);
    console.log(`    governance { assimilation_memory_budget: auto max 50MB } → ${computeAutoAssimilationBudgetMB(50)} MB`);
    console.log(`    governance { }                                          → ${autoBudget} MB (omitted = auto)`);
    console.log(`    governance { assimilation_memory_budget: 100MB }       → 100 MB (explicit)`);
    console.log();
    console.log(`  Ceiling tiers: <4GB RAM → 50MB · 4–16GB → 128MB · >16GB → 256MB\n`);
    process.exit(0);
  }

  if (command === "verify") {
    const name = basename(fungiFile, ".fungi");
    const manifestPath = `build/${name}.lmanifest`;
    if (!existsSync(manifestPath)) {
      console.error(`❌ FUNGI-MANIFEST-MISSING: No manifest found at ${manifestPath}`);
      console.error(`   Run 'galerina build ${fungiFile}' first to generate the manifest.`);
      process.exit(1);
    }
    try {
      const { decodeCBOR, encodeCBOR } = await import(
        new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
      );
      const manifestBytes = new Uint8Array(readFileSync(manifestPath));
      const { value: manifest } = decodeCBOR(manifestBytes);

      // Check 1: sourceHash
      const actualHash = "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
      if (manifest.sourceHash !== actualHash) {
        console.error(`❌ FUNGI-MANIFEST-TAMPER: Source hash mismatch for '${fungiFile}'`);
        console.error(`   Manifest has: ${manifest.sourceHash}`);
        console.error(`   Current file: ${actualHash}`);
        console.error(`   The source has been modified since the manifest was generated.`);
        console.error(`   Rebuild with: galerina build ${fungiFile}`);
        process.exit(1);
      }

      // Check 2: CBOR round-trip canonicality
      const reEncoded = encodeCBOR(manifest);
      const canonical = manifestBytes.length === reEncoded.length &&
        manifestBytes.every((b, i) => b === reEncoded[i]);
      if (!canonical) {
        console.error(`❌ FUNGI-MANIFEST-NONCANONICAL: CBOR round-trip failed — manifest is non-canonical`);
        process.exit(1);
      }

      // Check 3: schema version — v1 = Ed25519-or-placeholder (default); v2 = a persisted hybrid signature (0102 / #34 (c)).
      if (manifest.schemaVersion !== "fungi.manifest.v1" && manifest.schemaVersion !== "fungi.manifest.v2") {
        console.error(`❌ FUNGI-MANIFEST-VERSION: Unknown schema version '${manifest.schemaVersion}'`);
        process.exit(1);
      }

      // Check 4: product identity is inside the signed manifest and must bind
      // exactly to this already-admitted CLI selection plus the semantic source
      // digest. Old/unbound, cross-product and relabelled manifests refuse.
      let expectedProductArtifactKey;
      let expectedProductIdentity;
      let actualProductIdentity;
      try {
        expectedProductArtifactKey = m.productArtifactKey(productAdmission.context, actualHash);
        expectedProductIdentity = m.canonicalProductArtifactIdentity(productAdmission.context, actualHash);
        actualProductIdentity = m.canonicalProductArtifactIdentity(manifest.productIdentity, actualHash);
      } catch (error) {
        console.error(`❌ PRODUCT_ARTIFACT_CONTEXT: manifest product identity is invalid (${error instanceof Error ? error.message : String(error)})`);
        process.exit(1);
      }
      if (manifest.productArtifactKey !== expectedProductArtifactKey
          || actualProductIdentity !== expectedProductIdentity) {
        console.error("❌ PRODUCT_ARTIFACT_MISMATCH: manifest product identity does not match the admitted CLI selection");
        process.exit(1);
      }

      // ── CERTIFIED-CONSUME PQ FLOOR (consume-side mirror of the sign-side certified gate, galerina.mjs:1917-1932) ──
      // The SIGN side mandates a hybrid Ed25519+ML-DSA-65 manifest when GALERINA_MANIFEST_PROFILE=certified, but the
      // CONSUME side only gated on GALERINA_PROFILE=production (= "a signature is required"), so a v1 (Ed25519-only)
      // manifest was ACCEPTED here even under a PQ-required posture (one-directional gap). Resolve certified the SAME
      // fail-secure way as the signer: trim+lowercase; only UNSET/empty or an explicit off/dev token relaxes; ANYTHING
      // ELSE set fail-secures to certified (a typo can never silently drop the PQ mandate — Adv #3). This is keyed on
      // GALERINA_MANIFEST_PROFILE (NOT GALERINA_PROFILE — orthogonal axes; production!=certified, Adv #1/#5) and is
      // evaluated on the AUTHORITATIVE decoded-CBOR `manifest` BEFORE the signature dispatch below, so a v1 manifest
      // (and any placeholder/unsigned/missing-json variant) is refused before it can reach the classical pass path
      // (Adv #2). The acceptance predicate is a subset of what the signer writes (schemaVersion "fungi.manifest.v2" +
      // sigAlgorithm "fungi.gov.sig.v2" + a both-half "|" signature; galerina.mjs:2045-2052) and of the existing v2
      // detection (1357-1358), so a valid v2 manifest passes and flows into the untouched hybrid-verify path (Adv #4).
      // DEFAULT (non-certified) consume is byte-for-byte unchanged — the whole block is a no-op when certified is off.
      // This sits inside the outer manifest try (catch at ~1520 always exits 1), so an error here is fail-closed (Adv #5).
      {
        const _mpRawV = String(process.env.GALERINA_MANIFEST_PROFILE ?? "").trim().toLowerCase();
        const _mpOffV = new Set(["", "dev", "development", "test", "off", "none", "default"]);
        const certifiedConsume = !_mpOffV.has(_mpRawV);
        if (certifiedConsume && _mpRawV !== "certified") {
          console.warn(`   ⚠️  FUNGI-MANIFEST-PROFILE-UNRECOGNIZED: GALERINA_MANIFEST_PROFILE='${process.env.GALERINA_MANIFEST_PROFILE}' is not recognized — fail-securing to certified (post-quantum signature REQUIRED at verify). Set 'certified' or 'dev' explicitly.`);
        }
        if (certifiedConsume) {
          const _sigV = manifest.governanceSignature;
          const _isV2Hybrid = manifest.schemaVersion === "fungi.manifest.v2"
            && _sigV && typeof _sigV === "object"
            && _sigV.sigAlgorithm === "fungi.gov.sig.v2"
            && typeof _sigV.signature === "string" && _sigV.signature.includes("|");
          if (!_isV2Hybrid) {
            console.error("❌ FUNGI-MANIFEST-PQ-REQUIRED: GALERINA_MANIFEST_PROFILE=certified requires a v2 hybrid Ed25519+ML-DSA-65 manifest " +
              "(schemaVersion 'fungi.manifest.v2', sigAlgorithm 'fungi.gov.sig.v2', a both-half '|' signature), but this manifest is not v2 hybrid. " +
              "Refusing to accept a classical-only (v1) manifest under a post-quantum-required posture (fail-closed, no PQ downgrade). " +
              "Rebuild under certified: GALERINA_MANIFEST_PROFILE=certified galerina keygen --hybrid && galerina build.");
            process.exit(1);
          }
        }
      }

      const proofCount = manifest.proofObligations?.length ?? 0;
      const constraintCount = manifest.derivedConstraints?.length ?? 0;

      // ── Signature verification (#109) ────────────────────────────────────────
      // Stage A: Ed25519-SHA256 (Node.js native crypto)
      // Stage B: ML-DSA-65 (NIST FIPS 204) — upgrade once Node.js adds FIPS 204 support
      // Signature is stored in the .lmanifest.json (human-readable counterpart)
      // AUDIT (profile-gated signature-required policy): in production an unsigned / placeholder /
      // incomplete manifest must fail-closed; dev keeps the informational behaviour. Default (no
      // GALERINA_PROFILE) is dev, so existing usage is byte-unchanged. Mirrors #178 fail-closed-in-prod.
      // FAIL-SECURE profile resolution: a set-but-unrecognized value (e.g. a typo'd "prod") resolves to
      // production with a warning, so a malformed profile can never silently disable this gate.
      const { resolveSigningProfileWarned } = await import("./governance/profile.mjs");
      const requireSigned = resolveSigningProfileWarned().profile === "production";
      const jsonManifestPath = `build/${name}.lmanifest.json`;
      let jsonSidecar = null;
      if (existsSync(jsonManifestPath)) {
        try {
          jsonSidecar = JSON.parse(readFileSync(jsonManifestPath, "utf-8"));
        } catch (err) {
          if (requireSigned) {
            console.error(`❌ FUNGI-MANIFEST-INVALID: could not read ${jsonManifestPath} — fail-closed: ${err.message}`);
            process.exit(1);
          }
          console.warn(`   ⚠️  Could not read .lmanifest.json: ${err.message}`);
        }
      }
      const governanceAdmission = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
      const verifyProgram = await import("./packages/fungi/core/governance-revocation/host/program-signing.mjs");
      const verifyRoot = verifyProgram.delegatedGovernanceRoot(".");
      try {
        governanceAdmission.loadGovernanceRevocations(verifyRoot);
      } catch (revErr) {
        console.error(`❌ FUNGI-REVOCATION-REGISTRY: revocation registry untrustworthy — fail-closed (cannot confirm key is not revoked): ${revErr.message}`);
        process.exit(1);
      }
      let verifiedSignature = false;
      const { selectManifestAuthSubject } = await import("./governance/manifest-subject-auth.mjs");
      const subject = selectManifestAuthSubject(manifest, jsonSidecar);
      if (subject.refuse) {
        console.error(`❌ ${subject.refuse}`);
        process.exit(1);
      }
      if (subject.unsigned) {
        console.error(`❌ FUNGI-MANIFEST-UNSIGNED: checked CBOR subject is unsigned; every profile requires a signature — fail-closed. Run: galerina keygen && galerina build`);
        process.exit(1);
      } else {
          const sig = subject.sig;
          const signedBody = subject.body;

            // ── 0102 / #34: HYBRID (v2) manifest signature branch — dispatch on the signature's OWN fields ──
            // A v2 sig is self-describing: sigAlgorithm "fungi.gov.sig.v2" OR algorithm "Ed25519+ML-DSA-65" OR a
            // pipe in the signature (base64url never contains '|', so a classical Ed25519 sig can't trip it).
            // Checked FIRST; the classical branch below becomes `else if`, so a v2 sig is NEVER decoded by the
            // single-key Buffer.from(sig.signature,'base64') path (which would silently truncate at the '|' —
            // Adv-1 #2). This mirrors the shipped verifyGovernanceSignature v2-refusal at proof-graph.ts:763.
            const isHybridSig = sig.sigAlgorithm === "fungi.gov.sig.v2" || sig.algorithm === "Ed25519+ML-DSA-65"
              || (typeof sig.signature === "string" && sig.signature.includes("|"));
            if (verifyProgram.isEphemeralSignature(sig)) {
              try {
                const receipt = verifyProgram.readDevelopmentReceipt(rest);
                if (requireSigned) throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: ephemeral development signature is not trusted in production");
                if (!receipt) throw new Error("FUNGI-MANIFEST-EPHEMERAL: this development signature requires the public receipt printed by its build (--dev-receipt)");
                verifyProgram.assertDevelopmentReceipt(receipt, manifest, manifestBytes);
                const { manifestSigningInput } = await import(
                  new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
                );
                verifyProgram.verifyEphemeralDevelopmentManifest(verifyRoot, manifest, {
                  production: requireSigned, signingInput: manifestSigningInput, session: receipt,
                });
                console.log("   🔐 Development signature verified against the supplied public receipt (development only)");
              } catch (err) {
                console.error("❌ " + err.message + " — fail-closed.");
                process.exit(1);
              }
            } else if (verifyProgram.isDelegatedSignature(sig)) {
              try {
                const { manifestSigningInput } = await import(
                  new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
                );
                verifyProgram.verifyDelegatedManifest(verifyRoot, manifest, { production: requireSigned, signingInput: manifestSigningInput });
                console.log("   🔐 Delegated program certificate and signature verified (keyId: " + sig.keyId.slice(0, 8) + "...)");
              } catch (err) {
                console.error("❌ FUNGI-MANIFEST-DELEGATION: " + err.message + " — fail-closed.");
                process.exit(1);
              }
            } else if (isHybridSig) {
              if (!sig.keyId || !sig.signature || !sig.bodyHash || sig.sigAlgorithm !== "fungi.gov.sig.v2" || !sig.signature.includes("|")) {
                console.error(`❌ FUNGI-MANIFEST-PQ-REQUIRED: incomplete/inconsistent or non-both-half hybrid (v2) signature — fail-closed (no PQ downgrade).`);
                process.exit(1);
              }
              try {
                // Revocation pre-check (same registry gate as the classical path).
                const { loadGovernanceRevocations } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
                const reg = loadGovernanceRevocations(".");
                if (reg.isRevoked(sig.keyId)) {
                  console.error(`❌ FUNGI-MANIFEST-REVOKED-KEY: manifest signed by REVOKED key ${sig.keyId} — fail-closed (Deny).`);
                  process.exit(1);
                }
                const edPubPath = join("governance", `signing-key-${sig.keyId}.pub.pem`);
                const mlPubPath = join("governance", `signing-key-${sig.keyId}.mldsa.pub.b64`);
                if (!existsSync(edPubPath) || !existsSync(mlPubPath)) {
                  console.error(`❌ FUNGI-MANIFEST-PUBKEY-MISSING: hybrid public key(s) missing for keyId ${sig.keyId} (${edPubPath} / ${mlPubPath}) — fail-closed (cannot verify both halves).`);
                  process.exit(1);
                }
                const { createPublicKey } = await import("node:crypto");
                const { manifestSigningInput, manifestSigCanon } = await import(
                  new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
                );
                const cc = await import(new URL("packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
                // RE-DERIVE bodyHash from the actual body over the SIGNER's canon — NEVER trust sig.bodyHash as
                // the signed input (Adv-1 #8). The recomputed hash is what goes into the reconstructed
                // envelope, so the signature only validates if it matches what was signed.
                const bodyHash = createHash("sha256").update(Buffer.from(manifestSigningInput(signedBody, manifestSigCanon(sig)))).digest("hex");
                // Defence-in-depth: the explicit bodyHash field must match the recomputed body.
                if (sig.bodyHash !== `sha256:${bodyHash}`) {
                  console.error(`❌ FUNGI-MANIFEST-TAMPER: v2 manifest bodyHash mismatch (declared ${sig.bodyHash} vs computed sha256:${bodyHash}) — fail-closed.`);
                  process.exit(1);
                }
                // Reconstruct the EXACT envelope the signer bound via the SAME shared helper (no drift).
                // generatedAt & evidence are excluded from the signed payload, so any value verifies.
                const envelope = cc.makeManifestEnvelope(bodyHash, signedBody.generatedAt);
                // Attach the persisted v2 signature in the ProofGraph-layer shape (algorithm + signature are the
                // only fields verifyGovernanceSignatureHybrid reads; proof-graph.ts:786-789).
                envelope.governanceSignature = { algorithm: "fungi.gov.sig.v2", signerKeyId: sig.keyId, signature: sig.signature, signedAt: sig.signedAt };
                // Published Ed25519 pubkey is PEM → DER SPKI (verifier expects DER, proof-graph.ts:797);
                // ML-DSA pubkey is base64 of raw bytes.
                const edPubDer = new Uint8Array(createPublicKey(readFileSync(edPubPath, "utf-8")).export({ type: "spki", format: "der" }));
                const mlPubRaw = new Uint8Array(Buffer.from(readFileSync(mlPubPath, "utf-8").trim(), "base64"));
                const valid = await cc.verifyGovernanceSignatureHybrid(envelope, edPubDer, mlPubRaw);
                if (valid) {
                  console.log(`   🔐🛡️  Hybrid signature verified (Ed25519+ML-DSA-65, keyId: ${sig.keyId.slice(0, 8)}...) — both halves over CBOR subject`);
                } else {
                  console.error(`❌ FUNGI-MANIFEST-TAMPER: hybrid signature verification FAILED (both halves required) — manifest may be tampered or PQ-downgraded.`);
                  process.exit(1);
                }
              } catch (err) {
                console.error(`❌ FUNGI-MANIFEST-TAMPER: hybrid signature verification could not be completed — fail-closed: ${err.message}`);
                process.exit(1);
              }
            } else if (sig.algorithm && sig.keyId && sig.signature) {
              // ── Key revocation pre-check (Gap B, zero-trust v(k) mandate) ──
              // A revoked key id is Deny even with a valid signature. The registry
              // is tamper-evident: fail closed if it is signed-but-invalid (edited
              // without re-signing) or unreadable; warn (but still enforce) while
              // it is unsigned.
              try {
                const { loadGovernanceRevocations } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
                const reg = loadGovernanceRevocations(".");
                if (reg.isRevoked(sig.keyId)) {
                  console.error(`❌ FUNGI-MANIFEST-REVOKED-KEY: manifest signed by REVOKED key ${sig.keyId} — fail-closed (Deny). See security/revocations/REV-2026-06.md`);
                  process.exit(1);
                }
              } catch (revErr) {
                console.error(`❌ FUNGI-REVOCATION-REGISTRY: revocation registry untrustworthy — fail-closed (cannot confirm key is not revoked): ${revErr.message}`);
                process.exit(1);
              }
              // Look for the public key file
              const pubKeyPath = join("governance", `signing-key-${sig.keyId}.pub.pem`);
              if (existsSync(pubKeyPath)) {
                try {
                  const { verify: cryptoVerify, createPublicKey } = await import("node:crypto");
                  const { manifestSigningInput, manifestSigCanon } = await import(
                    new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
                  );
                  const pubKeyPem = readFileSync(pubKeyPath, "utf-8");
                  const publicKey = createPublicKey(pubKeyPem);

                  // Reconstruct the EXACT signed bytes by stripping the signature and re-canonicalizing
                  // in the format named by the signature (`canon`: RFC 8785 JCS for new sigs, pretty-JSON
                  // "legacy" for older ones). One shared helper keeps signer + verifier from drifting.
                  const manifestForVerification = manifestSigningInput(signedBody, manifestSigCanon(sig));

                  // Ed25519 uses deterministic signing — pass null as algorithm (per RFC 8032)
                  const valid = cryptoVerify(null, Buffer.from(manifestForVerification), publicKey, Buffer.from(sig.signature, "base64"));

                  if (valid) {
                    console.log(`   🔐 Signature verified (${sig.algorithm}, keyId: ${sig.keyId.slice(0, 8)}...) over CBOR subject`);
                  } else {
                    console.error(`❌ FUNGI-MANIFEST-TAMPER: Signature verification FAILED — manifest may be tampered`);
                    process.exit(1);
                  }
                } catch (err) {
                  // AUDIT FIX (fail-closed): a manifest that CLAIMS a signature but whose verification
                  // cannot be COMPLETED (malformed key/sig, crypto error) must DENY — not warn-and-pass.
                  // Treating present-but-unverifiable as fine is the canonical fail-open. (The genuinely
                  // unsigned/dev case is handled by the `=== "placeholder"` branch below, unaffected.)
                  console.error(`❌ FUNGI-MANIFEST-TAMPER: signature verification could not be completed — fail-closed: ${err.message}`);
                  process.exit(1);
                }
              } else {
                // AUDIT FIX (fail-closed): the manifest asserts a signature but its public key is absent,
                // so integrity cannot be verified — DENY rather than skip.
                console.error(`❌ FUNGI-MANIFEST-PUBKEY-MISSING: public key ${pubKeyPath} not found but manifest asserts a signature — fail-closed (cannot verify integrity)`);
                process.exit(1);
              }
            } else {
              // Signature object present but INCOMPLETE — fail closed in every profile.
              console.error(`❌ FUNGI-MANIFEST-UNSIGNED: signature object is incomplete (missing algorithm/keyId/signature); every profile requires a valid signature — fail-closed.`);
              process.exit(1);
            }
            try {
              if (!verifyProgram.isEphemeralSignature(sig) && verifyProgram.readDevelopmentReceipt(rest)) {
                throw new Error("FUNGI-MANIFEST-TAMPER: development receipt does not match this manifest");
              }
              if (!verifyProgram.isDelegatedSignature(sig) && !verifyProgram.isEphemeralSignature(sig)) {
                governanceAdmission.assertManifestSigner(verifyRoot, sig.keyId);
                await verifyProgram.assertManifestAuthority(verifyRoot, sig.keyId, requireSigned);
              }
            } catch (signerErr) {
              console.error("❌ FUNGI-MANIFEST-REVOKED-KEY: manifest signer refused — fail-closed (Deny): " + signerErr.message);
              process.exit(1);
            }
            verifiedSignature = true;
      }

      const verifiedManifestSignature = subject.sig;
      const manifestSigned = verifiedManifestSignature && verifiedManifestSignature.algorithm
        && verifiedManifestSignature.keyId && verifiedManifestSignature.signature ? 1 : 0;
      if (governanceAdmission.manifestAdmissionVerdict(1, manifestSigned, 1, verifiedSignature ? 1 : 0) !== 1) {
        console.error("❌ FUNGI-MANIFEST-UNSIGNED: manifest admission did not verify a signed manifest — fail-closed.");
        process.exit(1);
      }
      console.log(`✅ ${fungiFile}: manifest verified`);
      console.log(`   Source hash:         ${actualHash.slice(0, 30)}...`);
      console.log(`   CBOR size:           ${manifestBytes.length}B (canonical ✅)`);
      console.log(`   Schema version:      ${manifest.schemaVersion}`);
      console.log(`   Flow count:          ${manifest.flowCount}`);
      console.log(`   Proof obligations:   ${proofCount}`);
      console.log(`   Derived constraints: ${constraintCount}`);
    } catch (e) {
      console.error(`❌ FUNGI-MANIFEST-INVALID: Failed to parse manifest — ${e.message}`);
      process.exit(1);
    }
    return;
  }

  if (errors.length > 0) {
    errors.forEach(e => console.error(`❌ ${e.code}: ${e.message}`));
    process.exit(1);
  }

  // ── Admission gate check for run command ─────────────────────────────────
  // Before executing, require a signed manifest matching the source.
  // This is the Stage A equivalent of the DSS.wasm admission check in Phase 5.
  if (command === "run") {
    const name = basename(fungiFile, ".fungi");
    const manifestPath = `build/${name}.lmanifest`;
    let manifestPresent = false;
    try {
      const st = lstatSync(manifestPath);
      manifestPresent = st.isFile() && !st.isSymbolicLink();
    } catch {
      manifestPresent = false;
    }
    const runAdmission = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
    const runProgram = await import("./packages/fungi/core/governance-revocation/host/program-signing.mjs");
    const runRoot = runProgram.delegatedGovernanceRoot(".");
    let absentManifest = false;
    try { lstatSync(manifestPath); }
    catch (e) { absentManifest = e.code === "ENOENT"; }

    // Direct source runs may rebuild an authentic manifest when the source changed.
    // An explicitly selected signed artifact is only verified and never rebuilt.
    let developmentReceipt;
    try {
      developmentReceipt = runProgram.readDevelopmentReceipt(rest);
    } catch (e) {
      console.error("❌ " + e.message + " — fail-closed.");
      process.exit(1);
    }
    const explicitSignedArtifact = rest.includes("--signed-artifact") || developmentReceipt !== undefined;
    const directSource = typeof fungiFile === "string" && fungiFile.endsWith(".fungi") && !explicitSignedArtifact;
    let rebuildForRun = absentManifest && !explicitSignedArtifact;
    let ephemeralSession = null;
    let runManifestBytes;
    if (manifestPresent && directSource) {
      let previous;
      try {
        const { decodeCBOR } = await import(
          new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
        );
        previous = decodeCBOR(new Uint8Array(readFileSync(manifestPath))).value;
      } catch {
        previous = undefined; // The admission gate below refuses unreadable manifests.
      }
      if (previous && typeof previous === "object") {
        const currentHash = "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
        const previousSig = previous.governanceSignature;
        const ephemeral = runProgram.isEphemeralSignature(previousSig);
        const changed = previous.sourceHash !== currentHash;
        const expired = !changed && runProgram.delegatedManifestExpired(runRoot, previous);
        if (changed || ephemeral || expired) {
          try {
            const { resolveSigningProfile } = await import("./governance/profile.mjs");
            const production = resolveSigningProfile().profile === "production";
            const { manifestSigningInput, manifestSigCanon } = await import(
              new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
            );
            if (runProgram.isDelegatedSignature(previousSig) && !runProgram.hasProgramDelegation(runRoot)) {
              throw new Error("FUNGI-MANIFEST-DELEGATION: previous program delegation is missing; refusing a development fallback");
            }
            await runProgram.verifyPreviousSourceManifest(runRoot, previous, { production, signingInput: manifestSigningInput, manifestSigCanon });
            rebuildForRun = true;
          } catch (e) {
            console.error("❌ FUNGI-MANIFEST-INVALID: existing manifest refused; automatic rebuild will not replace it — fail-closed: " + e.message);
            process.exit(1);
          }
        }
      }
    }
    if (rebuildForRun) {
      let signingMode;
      try {
        runAdmission.loadGovernanceRevocations(runRoot);
        signingMode = runProgram.automaticSigningMode(".");
        const { resolveSigningProfile } = await import("./governance/profile.mjs");
        if (signingMode === "ephemeral" && resolveSigningProfile().profile === "production") {
          throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: automatic signing requires a delegated program certificate service unless GALERINA_PROFILE explicitly selects development or test");
        }
        if (signingMode === "delegated") {
          const { createProgramCertificateAuthority } = await import("./packages/fungi/core/generic-hardware-evidence/host/certificates.mjs");
          const status = createProgramCertificateAuthority({ root: runRoot }).status();
          if (status.verdict !== 1) throw new Error("program certificate delegation refused: " + status.reason);
        }
      } catch (e) {
        console.error("❌ FUNGI-MANIFEST-INVALID: could not complete the required revocation admission — fail-closed: " + e.message);
        process.exit(1);
      }
      console.error("   Building and signing " + fungiFile + " automatically before running.");
      const buildArgs = [...process.argv.slice(2)];
      const runIndex = buildArgs.indexOf("run");
      if (runIndex < 0) {
        console.error("❌ FUNGI-MANIFEST-MISSING: cannot start the automatic build — refusing to run (fail-closed).");
        process.exit(1);
      }
      const buildEnv = { ...process.env, [runProgram.AUTOMATIC_RUN_SIGNING]: signingMode };
      for (const key of Object.keys(buildEnv)) {
        if (key.startsWith("GALERINA_SIGNING_")) delete buildEnv[key];
      }
      const automaticBuild = spawnSync(process.execPath,
        [...process.execArgv, fileURLToPath(import.meta.url), ...buildArgs.slice(0, runIndex), "build", fungiFile],
        { cwd: process.cwd(), env: buildEnv, encoding: "utf8", shell: false, timeout: 120000,
          stdio: ["ignore", "pipe", "pipe", "pipe"] });
      if (automaticBuild.stdout) process.stderr.write(automaticBuild.stdout);
      if (automaticBuild.stderr) process.stderr.write(automaticBuild.stderr);
      if (automaticBuild.status !== 0) {
        console.error("❌ FUNGI-MANIFEST-MISSING: automatic signed build failed — refusing to run (fail-closed).");
        process.exit(1);
      }
      try {
        const st = lstatSync(manifestPath);
        manifestPresent = st.isFile() && !st.isSymbolicLink();
        const { decodeCBOR } = await import(
          new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
        );
        const bytes = readFileSync(manifestPath);
        const produced = decodeCBOR(new Uint8Array(bytes)).value;
        if (signingMode === "ephemeral") {
          ephemeralSession = JSON.parse(String(automaticBuild.output?.[3] ?? ""));
          if (ephemeralSession.manifestSha256 !== createHash("sha256").update(bytes).digest("hex") ||
              !runProgram.isEphemeralSignature(produced.governanceSignature)) {
            throw new Error("automatic build did not return the expected ephemeral signature");
          }
        } else if (!runProgram.isDelegatedSignature(produced.governanceSignature)) {
          throw new Error("automatic build did not return a delegated signature");
        }
      } catch (e) {
        console.error("❌ FUNGI-MANIFEST-INVALID: automatic signed build could not be verified — fail-closed: " + e.message);
        process.exit(1);
      }
    }
    if (!manifestPresent) {
      runAdmission.manifestAdmissionVerdict(0, 0, 0, 0);
      console.error("❌ FUNGI-MANIFEST-MISSING: No regular manifest found at " + manifestPath + " — refusing to run (fail-closed). Run 'galerina build " + fungiFile + "' first.");
      process.exit(1);
    }
    {
      let manifest;
      try {
        const { decodeCBOR } = await import(
          new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
        );
        const manifestBytes = new Uint8Array(readFileSync(manifestPath));
        runManifestBytes = manifestBytes;
        manifest = decodeCBOR(manifestBytes).value;
        const actualHash = "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
        if (manifest.sourceHash !== actualHash) {
          console.error(`❌ FUNGI-MANIFEST-TAMPER: Source has changed since manifest was signed.`);
          console.error(`   Manifest: ${manifest.sourceHash}`);
          console.error(`   Current:  ${actualHash}`);
          console.error(`   Rebuild with: galerina build ${fungiFile}`);
          process.exit(1);
        }
      } catch (e) {
        // AUDIT FIX (fail-closed): a manifest that EXISTS but cannot be read/decoded is suspicious
        // (possible tamper of the authoritative CBOR) — DENY rather than silently proceed. An ABSENT
        // manifest is the dev "run the source directly" case, already handled by the existsSync guard.
        console.error(`❌ FUNGI-MANIFEST-INVALID: admission manifest ${manifestPath} is present but could not be read/decoded — fail-closed: ${e.message}`);
        process.exit(1);
      }

      // ── CERTIFIED-CONSUME PQ FLOOR at run-admission (consume-side mirror of the sign-side certified gate) ──
      // Independent of GALERINA_PROFILE (Adv #5): the production-gated block below only fires under
      // GALERINA_PROFILE=production, so a present v1 (Ed25519-only) manifest was admitted to RUN even under a
      // PQ-required posture. Resolve certified the SAME fail-secure way as the signer (trim+lowercase; only
      // unset/empty or an explicit off/dev token relaxes; anything else set fail-secures to certified — Adv #3),
      // keyed on GALERINA_MANIFEST_PROFILE not GALERINA_PROFILE (Adv #1). Evaluated on the authoritative decoded-CBOR
      // `manifest` BEFORE the classical run path (Adv #2): when certified, the present manifest MUST be v2 hybrid
      // (subset of the signer/run-detect predicate, so a valid v2 still runs — Adv #4) or we refuse fail-closed.
      // Scoped INSIDE the existing existsSync(manifestPath) guard, so the no-manifest raw-run posture is untouched
      // (this only rejects a PRESENT v1 manifest); every violation process.exit(1)s — never warn-and-continue.
      // DEFAULT (non-certified) admission below is byte-for-byte unchanged (no-op when certifiedRun is false).
      {
        const _mpRawR = String(process.env.GALERINA_MANIFEST_PROFILE ?? "").trim().toLowerCase();
        const _mpOffR = new Set(["", "dev", "development", "test", "off", "none", "default"]);
        const certifiedRun = !_mpOffR.has(_mpRawR);
        if (certifiedRun && _mpRawR !== "certified") {
          console.warn(`   ⚠️  FUNGI-MANIFEST-PROFILE-UNRECOGNIZED: GALERINA_MANIFEST_PROFILE='${process.env.GALERINA_MANIFEST_PROFILE}' is not recognized — fail-securing to certified (post-quantum signature REQUIRED to run). Set 'certified' or 'dev' explicitly.`);
        }
        if (certifiedRun) {
          const _sigR = manifest && manifest.governanceSignature;
          const _isV2HybridR = manifest && manifest.schemaVersion === "fungi.manifest.v2"
            && _sigR && typeof _sigR === "object"
            && _sigR.sigAlgorithm === "fungi.gov.sig.v2"
            && typeof _sigR.signature === "string" && _sigR.signature.includes("|");
          if (!_isV2HybridR) {
            console.error("❌ FUNGI-MANIFEST-PQ-REQUIRED: GALERINA_MANIFEST_PROFILE=certified requires a v2 hybrid Ed25519+ML-DSA-65 manifest " +
              "(schemaVersion 'fungi.manifest.v2', sigAlgorithm 'fungi.gov.sig.v2', a both-half '|' signature), but this flow's manifest is not v2 hybrid. " +
              "Refusing to run a classical-only (v1) manifest under a post-quantum-required posture (fail-closed, no PQ downgrade). " +
              "Rebuild under certified: GALERINA_MANIFEST_PROFILE=certified galerina keygen --hybrid && galerina build.");
            process.exit(1);
          }
        }
      }

      // ── AUDIT: production-gated signature + revocation admission (verify-if-present) ───────────
      // The sourceHash check above is SELF-REFERENTIAL — an attacker who edits the source AND rewrites
      // the manifest's sourceHash passes it. Only the SIGNATURE binds the manifest to a trusted signer,
      // and only the revocation registry catches a stolen-but-revoked key. So in production, RUNNING a
      // flow whose present manifest is unsigned/placeholder, tamper-flagged, signed by a REVOKED key, or
      // missing its public key must fail-closed. Dev (the default profile) keeps today's sourceHash-only
      // behaviour byte-for-byte; this is additive and fires ONLY under GALERINA_PROFILE=production.
      // (Defence-in-depth, not sole enforcement — the run residual is bounded: the governed runtime
      // re-derives effects from the sourceHash-bound source and the WASM gate attests over the binary.)
      // Every profile requires a signed, non-revoked manifest before execution.
      const { resolveSigningProfileWarned: resolveRunProfile } = await import("./governance/profile.mjs");
      const runProduction = resolveRunProfile().profile === "production";
      {
        try {
          // #67 — verify the AUTHORITATIVE CBOR directly (self-contained); the human-readable .json is
          // never consulted. This is possible because new builds sign over RFC 8785 canonical JSON, which
          // is representation-independent, so the signed bytes reconstruct identically from the decoded CBOR.
          const { manifestSigningInput, manifestSigCanon } = await import(
            new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
          );
          const sig = manifest && manifest.governanceSignature;
          if (!sig || typeof sig !== "object" || Array.isArray(sig) || !(sig.algorithm && sig.keyId && sig.signature) || sig.signature === "placeholder") {
            console.error(`❌ FUNGI-MANIFEST-UNSIGNED: the authoritative manifest is unsigned/placeholder but GALERINA_PROFILE=production requires a signature to run — fail-closed. Run: galerina keygen && galerina build ${fungiFile}`);
            process.exit(1);
          }
          // ── 0102 / #34: HYBRID (v2) admission branch — self-describing on the signature's own fields ──
          // A v2 sig MUST be verified with BOTH halves; it must NOT reach the classical legacy-format guard
          // (which would mis-reject the jcs v2 sig) NOR the single-key cryptoVerify below (Adv-1 #2 / Adv-2 #2).
          const runIsDelegated = runProgram.isDelegatedSignature(sig);
          const runIsEphemeral = runProgram.isEphemeralSignature(sig);
          if (developmentReceipt) {
            runProgram.assertDevelopmentReceipt(developmentReceipt, manifest, runManifestBytes);
            ephemeralSession = developmentReceipt;
          }
          const runIsHybridSig = sig.sigAlgorithm === "fungi.gov.sig.v2" || sig.algorithm === "Ed25519+ML-DSA-65"
            || (typeof sig.signature === "string" && sig.signature.includes("|"));
          if (runIsEphemeral) {
            runProgram.verifyEphemeralDevelopmentManifest(runRoot, manifest, {
              production: runProduction, signingInput: manifestSigningInput, session: ephemeralSession,
            });
          } else if (runIsDelegated) {
            runProgram.verifyDelegatedManifest(runRoot, manifest, { production: runProduction, signingInput: manifestSigningInput });
          } else if (runIsHybridSig) {
            if (sig.sigAlgorithm !== "fungi.gov.sig.v2" || !sig.bodyHash || !sig.keyId || !String(sig.signature).includes("|")) {
              console.error(`❌ FUNGI-MANIFEST-PQ-REQUIRED: incomplete/inconsistent or non-both-half hybrid (v2) signature — refusing to run (fail-closed, no PQ downgrade).`);
              process.exit(1);
            }
            const isRevoked = await productionOrDevRevocation(".");
            if (isRevoked(sig.keyId)) {
              console.error(`❌ FUNGI-MANIFEST-REVOKED-KEY: manifest signed by REVOKED key ${sig.keyId} — refusing to run (fail-closed, Deny).`);
              process.exit(1);
            }
            const edPubPath = join("governance", `signing-key-${sig.keyId}.pub.pem`);
            const mlPubPath = join("governance", `signing-key-${sig.keyId}.mldsa.pub.b64`);
            if (!existsSync(edPubPath) || !existsSync(mlPubPath)) {
              console.error(`❌ FUNGI-MANIFEST-PUBKEY-MISSING: hybrid public key(s) missing for keyId ${sig.keyId} — refusing to run (fail-closed, cannot verify both halves).`);
              process.exit(1);
            }
            const { createPublicKey } = await import("node:crypto");
            const cc = await import(new URL("packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
            const { governanceSignature: _omitH, ...withoutSigH } = manifest;
            // RE-DERIVE bodyHash from the decoded CBOR body over sig's canon (jcs → representation-independent,
            // self-verifiable from CBOR per #67); never trust sig.bodyHash as the signed input.
            const runBodyHash = createHash("sha256").update(Buffer.from(manifestSigningInput(withoutSigH, manifestSigCanon(sig)))).digest("hex");
            if (sig.bodyHash !== `sha256:${runBodyHash}`) {
              console.error(`❌ FUNGI-MANIFEST-TAMPER: v2 manifest bodyHash mismatch — refusing to run (fail-closed).`);
              process.exit(1);
            }
            // Reconstruct the signed envelope via the SAME shared helper the signer/verify paths use.
            const envelope = cc.makeManifestEnvelope(runBodyHash, manifest.generatedAt);
            envelope.governanceSignature = { algorithm: "fungi.gov.sig.v2", signerKeyId: sig.keyId, signature: sig.signature, signedAt: sig.signedAt };
            const edPubDer = new Uint8Array(createPublicKey(readFileSync(edPubPath, "utf-8")).export({ type: "spki", format: "der" }));
            const mlPubRaw = new Uint8Array(Buffer.from(readFileSync(mlPubPath, "utf-8").trim(), "base64"));
            const sigOkHybrid = await cc.verifyGovernanceSignatureHybrid(envelope, edPubDer, mlPubRaw);
            if (!sigOkHybrid) {
              console.error(`❌ FUNGI-MANIFEST-TAMPER: hybrid manifest signature verification FAILED (both halves required) — refusing to run (fail-closed).`);
              process.exit(1);
            }
          } else {
          // A legacy (pretty-JSON) signature can't be self-verified from CBOR (key order is not preserved
          // through canonical CBOR) — push toward the current canonical signer rather than mis-report it as tampered.
          if (manifestSigCanon(sig) !== "jcs") {
            console.error(`❌ FUNGI-MANIFEST-LEGACY-FORMAT: the authoritative CBOR carries a legacy-format signature that cannot be self-verified — rebuild with the current canonical signer: galerina build ${fungiFile}`);
            process.exit(1);
          }
          // A revoked signer is Deny even with a cryptographically valid signature.
          const isRevoked = await productionOrDevRevocation(".");
          if (isRevoked(sig.keyId)) {
            console.error(`❌ FUNGI-MANIFEST-REVOKED-KEY: manifest signed by REVOKED key ${sig.keyId} — refusing to run (fail-closed, Deny).`);
            process.exit(1);
          }
          // Signature integrity over the manifest body (mirrors verify / #109).
          const pubKeyPath = join("governance", `signing-key-${sig.keyId}.pub.pem`);
          if (!existsSync(pubKeyPath)) {
            console.error(`❌ FUNGI-MANIFEST-PUBKEY-MISSING: public key ${pubKeyPath} not found but the manifest asserts a signature — fail-closed (cannot verify before running).`);
            process.exit(1);
          }
          const { verify: cryptoVerify, createPublicKey } = await import("node:crypto");
          const { governanceSignature: _omit, ...withoutSig } = manifest;
          const sigOk = cryptoVerify(null, Buffer.from(manifestSigningInput(withoutSig, manifestSigCanon(sig))), createPublicKey(readFileSync(pubKeyPath, "utf-8")), Buffer.from(sig.signature, "base64"));
          if (!sigOk) {
            console.error(`❌ FUNGI-MANIFEST-TAMPER: manifest signature verification FAILED — refusing to run (fail-closed).`);
            process.exit(1);
          }
          }
          try {
            if (!runProgram.isDelegatedSignature(manifest.governanceSignature) &&
                !runProgram.isEphemeralSignature(manifest.governanceSignature)) {
              runAdmission.assertManifestSigner(runRoot, manifest.governanceSignature.keyId);
              await runProgram.assertManifestAuthority(runRoot, manifest.governanceSignature.keyId, runProduction);
            }
          } catch (signerErr) {
            console.error("❌ FUNGI-MANIFEST-REVOKED-KEY: manifest signer refused — refusing to run (fail-closed, Deny): " + signerErr.message);
            process.exit(1);
          }
          if (runAdmission.manifestAdmissionVerdict(1, 1, 1, 1) !== 1) {
            throw new Error("manifest admission refused");
          }
        } catch (e) {
          // Only genuine errors reach here (bad JSON / unreadable key / crypto error / untrustworthy
          // registry); the explicit process.exit(1) calls above terminate synchronously, they do not
          // throw. Any failure to COMPLETE the admission check is itself fail-closed.
          console.error(`❌ FUNGI-MANIFEST-INVALID: could not complete the required signature/revocation admission — fail-closed: ${e.message}`);
          process.exit(1);
        }
      }
    }

    // ── #125 secure-flow-run — run secure/effectful flows through the GOVERNED runtime ──
    // The raw WASM `--invoke` surface (below) only exports PURE flows returning a primitive.
    // Secure/effectful flows (effects, secrets, Result/Void returns) — and any flow the WASM
    // emitter can't yet lower — must run through the full governed pipeline: m.run() builds a
    // ContractEnforcer from the contract + a FAIL-CLOSED CapabilityHost granting ONLY the flow's
    // declared effects, then executes with audit + proof chain. `--governed` routes here and
    // returns BEFORE WASM assembly (which a secure flow may not compile through at all).
    if (rest.includes("--governed")) {
      const gflag = (n, d) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : d; };
      const gflow = gflag("--invoke", parsed.flows[0]?.name);
      const gmeta = (parsed.flows ?? []).find(f => f.name === gflow);
      if (!gmeta) {
        console.error(`No flow named '${gflow}'. Declared: ${(parsed.flows ?? []).map(f => f.name).join(", ") || "(none)"}`);
        process.exit(1);
      }
      // Marshal from the flow's DECLARED parameter types, never from lexical guessing. The previous
      // marshaller tagged every numeric-looking token as Int, every other token as String and silently
      // ignored surplus values. That let a scalar reach an Array parameter and execute a default/empty
      // path — false parity evidence. This legacy CLI admits only exact scalar profiles; structured
      // values use a typed admitted execution surface instead.
      const gparams = (gmeta.params ?? []).map((parameter, index) => {
        const text = String(parameter);
        const separator = text.indexOf(":");
        const nameParts = separator > 0 ? text.slice(0, separator).trim().split(/\s+/) : [];
        const name = nameParts[nameParts.length - 1] ?? "";
        const withMetadata = separator > 0 ? text.slice(separator + 1).trim() : "";
        const type = withMetadata.split(/\s+source_from\s+/u, 1)[0]?.trim() ?? "";
        if (name === "" || type === "") {
          console.error(`REFUSED: governed parameter metadata #${index + 1} is malformed; execution denied.`);
          process.exit(2);
        }
        return { name, type };
      });
      const invokeAt = rest.indexOf("--invoke");
      const gposArgs = (invokeAt >= 0 ? rest.slice(invokeAt + 2) : []).filter(a => a !== "--governed");
      if (gposArgs.length !== gparams.length) {
        console.error(
          `REFUSED: governed invoke of '${gflow}' expected ${gparams.length} positional argument(s) ` +
          `but received ${gposArgs.length}; exact arity is required.`,
        );
        process.exit(2);
      }
      // MEM-R30 (gap 4.6/H13): the governed path marshals through the SAME declared-type admission as
      // raw --invoke (admitInvokeArg). Each argument yields a K3 verdict (ALLOW / DENY / UNKNOWN); the
      // verdicts fold with strong Kleene AND (min) and only an exact ALLOW runs. Int/Int32 are canonical
      // decimals inside i32 (the old check admitted anything up to 2^53), Int64/UInt64 are parsed as
      // BigInt within their exact ranges and never pass through Number. Rejected text is never echoed.
      for (let i = 0; i < gparams.length; i++) {
        if (gparams[i] === undefined || gposArgs[i] === undefined) {
          console.error(`REFUSED: governed argument #${i + 1} has no exact parameter binding; execution denied.`);
          process.exit(2);
        }
      }
      const gverdicts = gparams.map((parameter, i) => admitInvokeArg(gposArgs[i], parameter.type, "governed"));
      const gfold = foldInvokeArgVerdicts(gverdicts);
      if (gfold.verdict !== "ALLOW") {
        const at = gfold.index;
        const parameter = gparams[at];
        console.error(governedRefusalLine(gfold.verdict, gfold.reason, at, parameter?.name ?? "", parameter?.type ?? ""));
        process.exit(2);
      }
      const gargs = new Map();
      for (let i = 0; i < gparams.length; i++) gargs.set(gparams[i].name, gverdicts[i].value);

      let gres;
      try {
        const { runPassiveGovernedFlow } = await import("./packages/fungi/core/compute-pacing/passive-governed-run.mjs");
        gres = await runPassiveGovernedFlow({ source, file: fungiFile, flowName: gflow, args: gargs });
      } catch {
        console.error("REFUSED: governed execution requires current passive hardware ALLOW evidence and a clean worker exit.");
        process.exit(2);
      }
      for (const line of gres.output ?? []) console.log(line);

      for (const d of gres.diagnostics ?? []) if (d.severity === "error") console.error(`  ✗ ${d.code}: ${d.message}`);
      for (const g of gres.governanceDiagnostics ?? []) if (g.severity === "error") console.error(`  ⛔ ${g.code}: ${g.message}`);

      if (!gres.ok) {
        console.error(`\n❌ Governed run of '${gflow}' FAILED (fail-closed) — see the FUNGI-* diagnostics above.`);
        process.exit(1);
      }

      const render = (val) => {
        if (!val) return "(void)";
        switch (val.__tag) {
          case "int": case "byte": case "float": return String(val.value);
          // MEM-R30: 64-bit values carry a bigint; print its exact decimal (JSON.stringify threw on it).
          case "int64": case "uint64": return typeof val.value === "bigint" ? val.value.toString() : "<error: invalid 64-bit payload>";
          case "bool": return val.value ? "true" : "false";
          case "string": return JSON.stringify(val.value);
          case "void": return "(void)";
          case "runtimeError": case "error": return `<error: ${val.message ?? "runtime error"}>`;
          // Result::Err carries its payload under `.error`, NOT `.value` (interpreter.ts GalerinaValue:
          // `{ __tag: "err", error: GalerinaValue }`; the Err ctor is at interpreter.ts ~2290). Without an
          // explicit case an err value fell through to `default` below, where `val.value` is undefined so
          // the `?? val.__tag` fallback printed the bare tag "err" instead of the payload. Render it
          // recursively as `Err(<payload>)` to mirror the standalone raw-WASM formatRunOutput() display
          // (e.g. Err("not positive")). Display-only — the interpreter value is untouched.
          case "err": return `Err(${render(val.error)})`;
          default: return JSON.stringify(val.value ?? val.__tag);
        }
      };
      const gexec = gres.execution;
      const geffects = gexec?.audit?.effectsObserved ?? gexec?.effectsObserved ?? [];
      // MEM-R30: a result declared Int/Int32 (or a narrower width) must fit that width exactly. A
      // 64-bit value or an out-of-range int is refused (DENY), never truncated or rounded for display.
      const gnarrow = checkDeclaredIntegerResult(gres.value, gmeta.returnType ?? "");
      if (gnarrow !== null) {
        console.error(`REFUSED: governed result of '${gflow}' does not fit declared ${String(gmeta.returnType).trim()} (K3 DENY ${gnarrow}); the value is not printed.`);
        process.exit(2);
      }
      console.log(render(gres.value));
      console.log(`\n🛡  governed · flow=${gflow} · tier=${gexec?.executionTier ?? "tree"} · effects=[${geffects.join(", ")}]`);
      return;
    }
  }

  // Compile to WASM
  // ── Production-gated governance floor (mirror of
  //    packages-ts/galerina-core-compiler/src/cli.ts:405-450) ───────────────────────────────────
  // The internal compiler bin (cli.ts) derives the effect-checker mode + FUNGI-TIER-001 tier-floor flag
  // from the build mode and SURFACES checkValueStates / checkEffects ERROR diagnostics so an
  // under-declared flow fails the build. The user-facing `galerina build` path did NEITHER: checkEffects
  // was 2-arg (enforceTierFloor defaulted false) and its `.diagnostics` were fed to emitGIR but never
  // inspected, so FUNGI-TIER-001 / FUNGI-VALUESTATE-008 / FUNGI-EFFECT-* errors never failed the build — only
  // codegen (assembled.valid) did. We gate strictness on the SAME fail-secure GALERINA_PROFILE resolver
  // the signing/admission gates already use (galerina.mjs:1815): UNSET/dev → enforcement OFF (zero-touch
  // local dev), exact "production" → ON, any set-but-unrecognized value fail-secures to ON. The
  // governed-run gate at ~1699-1705 is the surfacing/exit model mirrored below.
  const { resolveSigningProfileWarned: resolveBuildProfile, usesProductionCompilerChecks } = await import("./governance/profile.mjs");
  resolveBuildProfile();
  const buildIsProduction = usesProductionCompilerChecks();
  const govErrors = [];
  for (const d of duplicateFlowDiagnostics(parsed.flows)) govErrors.push(d); // S2 X-DUP: refuse before the backend
  let fx;
  if (buildIsProduction) {
    // PRODUCTION ONLY: turn on the flow-kind tier floor (FUNGI-TIER-001) and escalate the boundary-input
    // check (FUNGI-VALUESTATE-008). mode is passed EXPLICITLY as the 3rd arg so enforceTierFloor lands in
    // the 4th position. checkEffects/emitGIR ignore `.diagnostics` for codegen (emitGIR reads only
    // observedEffects), so the floored fx produces byte-identical GIR — the floor only adds diagnostics.
    fx = m.checkEffects(parsed.flows, parsed.ast, "production", true);
    for (const result of fx) {
      for (const d of result.diagnostics ?? []) {
        if (d.severity === "error") govErrors.push(d);
      }
    }
  } else {
    // DEV / CHECK / UNSET: no tier floor, checkEffects diagnostics stay advisory (mode defaults to
    // "production", enforceTierFloor defaults to false) — `fx` is byte-identical to the pre-existing call.
    fx = m.checkEffects(parsed.flows, parsed.ast);
    // P2 (threat-model): EVEN in dev, two effect invariants fail closed — FUNGI-EFFECT-003 (effectful op in
    // a PURE flow, a boundary breach) and FUNGI-STDLIB-002 (deny-by-default unrecognized effectful method).
    // The production branch above already folds ALL error diagnostics; this keeps these two fail-closed at
    // every profile (the broader EFFECT-001/STDLIB-001 class stays dev-advisory, by design).
    // FUNGI-EFFECT-006 (deny-only effect, 2026-07-02) joins the always-fail-closed set:
    // a deny-only name is never grantable at ANY profile, so even dev/check refuse.
    const INTEGRITY_EFFECT_CODES = new Set(["FUNGI-EFFECT-003", "FUNGI-STDLIB-002", "FUNGI-EFFECT-006"]);
    for (const result of fx) {
      for (const d of result.diagnostics ?? []) {
        if (d.severity === "error" && INTEGRITY_EFFECT_CODES.has(d.code)) govErrors.push(d);
      }
    }
  }
  // UNCONDITIONAL value-state gate (mirror of cli.ts:416 + runtime.ts:116 — the internal compiler bin and
  // the governed runtime BOTH run checkValueStates on every build/run). The FUNGI-NUMERIC-001 numeric-
  // truncation gate is fail-closed and NOT mode-gated: a still-unlowerable 64-bit width (UInt64) the WASM
  // backend would silently truncate 64→32 (CWE-704) MUST reject the build REGARDLESS of profile. This scan
  // previously ran ONLY under GALERINA_PROFILE=production, so a default `build` of an unlowerable-width flow
  // silently emitted a truncating module (the verified hole). The MODE only governs whether the
  // migration-grade FUNGI-VALUESTATE-008 boundary warning ALSO escalates to a fail-closed error (production)
  // or stays a warning (dev). Int64 is no longer rejected here — the emitter now lowers it faithfully.
  const valueStateResult = m.checkValueStates(parsed.ast, buildIsProduction ? "production" : "development");
  for (const d of valueStateResult.diagnostics ?? []) {
    if (d.severity === "error") govErrors.push(d);
  }
  // Event authority is unconditional: undeclared or contract-forbidden emits
  // must refuse every artifact-producing profile.
  for (const d of m.checkEvents(parsed.ast).diagnostics ?? []) {
    if (d.severity === "error") govErrors.push(d);
  }
  // SECURITY type-codes (S1/S2, battery bridge 0148 F1/F2) fail the build/run CLOSED in EVERY profile —
  // the broader FUNGI-TYPE-* class stays advisory (folded only under --strict-types, the ~150-baseline
  // reason), but these two are fail-OPEN holes that a signed artifact must never carry (measured: build
  // formerly minted a signed .wasm for `if <Verdict>` / `v >= 1`). Unconditional and in the SHARED compile
  // section (not build-scoped) so `run --invoke` refuses them too — a fail-open must not execute either.
  for (const d of m.checkTypes(parsed.ast).diagnostics ?? []) {
    if (d.severity === "error" && SECURITY_TYPE_CODES.has(d.code)) govErrors.push(d);
  }
  // MEM-R30b (gap 4.6/H13): integer-width narrowing (Int64 -> Int, UInt64 <-> Int64, ...) fails closed in
  // EVERY profile here in the shared section, so `build` and raw `run --invoke` both refuse it before any
  // WASM is generated. Before this the raw path only failed late, inside wabt validation.
  for (const d of integerNarrowingDiagnostics(m.checkTypes(parsed.ast).diagnostics ?? [])) govErrors.push(d);
  // RD-0234b Class A(iii): the bundled build path never ran symbol resolution, so a file
  // referencing an UNRESOLVED symbol (typo'd flow / missing helper) still minted a hybrid-signed
  // manifest. Mirror cli.ts and fail the BUILD closed on any unresolved-symbol (FUNGI-NAME-*) error.
  // Scoped to `build` ONLY: this shared compile section is also reached by `run --invoke` (which needs
  // the WASM), and name-resolution is a SIGNING concern — a `run` name issue surfaces at execution
  // anyway, and gating it here would pre-empt run's own "not in the WASM --invoke surface" guidance.
  if (command === "build") {
    try {
      for (const d of (m.resolveSymbols(parsed.ast).diagnostics ?? [])) {
        if (d.severity === "error") govErrors.push(d);
      }
    } catch { /* resolver unavailable → the full security gate below still applies (fail-closed) */ }
  }
  if (govErrors.length > 0) {
    for (const d of govErrors) {
      const loc = d.location?.line !== undefined ? ` (${fungiFile}:${d.location.line}:${d.location.column ?? 0})` : "";
      console.error(`  ⛔ ${d.code}: ${d.message}${loc}`);
    }
    const profileNote = buildIsProduction ? " under GALERINA_PROFILE=production" : "";
    console.error(`\n❌ Build of '${fungiFile}' FAILED (fail-closed${profileNote}) — ${govErrors.length} governance error(s) above. Declare the required tier/effects (or seal/gate boundary inputs) and rebuild.`);
    process.exit(1);
  }
  const { gir } = m.emitGIR(parsed.ast, parsed.flows, fx);
  const watModule = m.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = m.renderWAT(watModule);
  const assembled = await m.assembleWAT(wat);

  if (!assembled.valid) {
    console.error("Compilation failed:", assembled.diagnostics.map(d => d.message).join("; "));
    process.exit(1);
  }

  // ── C2 (threat-model) — never SIGN a non-faithful stub as if it were a faithful artifact ──────
  // The JS assembler returns a `valid:true` STUB carrying a "NOT a faithful compile" diagnostic when
  // wabt declines the WAT (wat-assembler.ts:240-247); a faithful compile returns diagnostics:[]. The
  // build path below hashes `assembled.wasm` INTO the SIGNED manifest, so signing a stub attests
  // fidelity over a silently-wrong binary (threat-model P1). Gate strictness on the SAME fail-secure
  // GALERINA_PROFILE resolver the rest of this function already uses: PRODUCTION fail-closes (refuse to
  // sign/ship a stub — the WASM emitter must faithfully lower the flow first); DEV warns loudly but
  // proceeds (the .wasm is for local inspection, a dev key is not a production trust anchor, and many
  // flows the emitter can't yet lower legitimately stub during local iteration).
  const faithfulCompile = assembled.diagnostics.length === 0;
  if (!faithfulCompile) {
    const stubReason = assembled.diagnostics.map(d => d.message).join("; ");
    if (buildIsProduction) {
      console.error(`  ⛔ FUNGI-EMIT-STUB: '${fungiFile}' did not lower to a FAITHFUL WASM module — the JS assembler produced a stub (${stubReason}).`);
      console.error(`\n❌ Build of '${fungiFile}' FAILED (fail-closed under GALERINA_PROFILE=production) — refusing to sign a non-faithful artifact: a signed stub would attest fidelity it does not have. The WASM emitter cannot yet faithfully lower this flow.`);
      process.exit(1);
    }
    console.warn(`  ⚠ FUNGI-EMIT-STUB: '${fungiFile}' lowered to a NON-FAITHFUL stub (${stubReason}). The .wasm is for local inspection only — it MUST NOT be shipped (a production build will fail closed here rather than sign it).`);
  }

  if (command === "build") {
    const name = packageBuild ? packageDescriptor.name : basename(fungiFile, ".fungi");
    if (typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name) || name.includes("..")) {
      console.error(`Error: artifact name '${name}' is not an admitted filename`);
      process.exit(1);
    }
    try {
      const { loadGovernanceRevocations } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
      loadGovernanceRevocations(await cliGovernanceRoot());
    } catch (e) {
      console.error(`❌ FUNGI-KEY-010: revocation registry untrusted — stopping build (fail-closed): ${e.message}`);
      process.exit(1);
    }
    const outDir = packageBuild ? join(packageBuild, "dist") : "build";
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, `${name}.wasm`), assembled.wasm);
    writeFileSync(join(outDir, `${name}.wat`), wat);

    // ── SIGNING-BOUNDARY GATE — the ONE production security gate (RD-0234/0234b) ──
    // Formerly (CG-4, 2026-07-01) this re-ran ONLY value-state / effects / governance,
    // and ONLY on the lenient (dev) path — so the bundled signing CLI still minted
    // hybrid-signed .lmanifests for taint injection (GNG-01), runtime monkey-patching
    // (Class A), and the @name{} escape hatch (Class D) in EVERY profile, because it ran
    // NONE of those checks. It now runs m.runProductionSecurityGate — the SAME complete
    // set cli.ts runs — in EVERY profile. Any error withholds the .lmanifest credential
    // (loudly, never silently); a production build additionally fails closed. The
    // .wasm/.wat still emit for local inspection.
    let mintManifest = true;
    try {
      const gate = m.runProductionSecurityGate(parsed.ast, parsed.flows, source, fungiFile);
      const gateErrors = gate.filter((d) => d.severity === "error");
      if (gateErrors.length > 0) {
        mintManifest = false;
        for (const d of gateErrors) {
          const loc = d.line !== undefined ? ` (${fungiFile}:${d.line}:${d.column ?? 0})` : "";
          console.error(`  ⛔ ${d.code}: ${d.message}${loc}`);
        }
        if (buildIsProduction) {
          console.error(`\n❌ Build of '${name}' FAILED (fail-closed under GALERINA_PROFILE=production) — ${gateErrors.length} security/governance violation(s) above. A signed .lmanifest is an admission credential; it is not minted for a violating artifact.`);
          process.exit(1);
        }
      }
    } catch (gateErr) {
      mintManifest = false; // cannot prove clean → do not sign (fail-closed)
      console.warn(`   ⚠️  Security gate failed (${gateErr.message}) — refusing to mint a manifest it cannot vouch for.`);
      if (buildIsProduction) process.exit(1);
    }
    if (!mintManifest) {
      console.warn(`  ⛔ CG-4 signing boundary: NOT minting a .lmanifest for '${name}' — the artifact fails the production security gate. Run GALERINA_PROFILE=production galerina build to see the errors; an unminted manifest is inadmissible at fuse (FUNGI-FUSE-UNSIGNED, fail-closed).`);
    }

    // ── Class E (RD-0234b): reconcile the SIGNED fuse ACL against the flows' PROVEN effects ──
    // build --package embeds package.fungi.json "capabilities" into the SIGNED manifest verbatim, so a
    // package could self-declare a NARROW ACL while its flows perform MORE — a host granting on that ACL
    // would be deceived. Deny-by-default (owner 2026-07-02: "verify caps ⊇ proven effects"): every effect
    // the flows declare MUST be covered by a declared capability, else refuse to sign (fail-closed). Pure
    // packages (no effects) pass trivially; the seam grant (e.g. network.inbound) is a superset, not a lie.
    if (packageBuild && mintManifest) {
      const declaredCaps = new Set(packageDescriptor.capabilities ?? []);
      const provenEffects = new Set();
      for (const f of (parsed.flows ?? [])) for (const e of (f.declaredEffects ?? [])) provenEffects.add(e);
      const uncovered = [...provenEffects].filter((e) => !declaredCaps.has(e));
      if (uncovered.length > 0) {
        mintManifest = false;
        console.error(`  ⛔ FUNGI-FUSE-ACL-UNDERDECLARED: package '${packageDescriptor.name}' declares capabilities [${[...declaredCaps].join(", ")}] but its flows perform effect(s) NOT covered by the ACL: ${uncovered.join(", ")}. A signed fuse ACL must cover every effect the package performs (deny-by-default) — add them to package.fungi.json "capabilities", or remove the effect.`);
        console.error(`\n❌ Refusing to sign package '${packageDescriptor.name}' — the fuse ACL under-declares its flows' effects (fail-closed).`);
        process.exit(1);
      }
    }

    // .lmanifest generation (DRCM Phase 3 task #67 — binary CBOR RFC 8949)
    if (mintManifest) try {
      const { generateManifest, serializeManifest, serializeManifestCBOR, prettyManifest, verifyManifestRoundTrip, manifestSigningInput } = await import(
        new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
      );
      const govResult = m.verifyGovernance(parsed.ast, parsed.flows,
        m.checkEffects(parsed.flows, parsed.ast), "dev");
      const baseManifest = generateManifest(
        source,
        toRepoRelative(fungiFile),
        parsed.flows,
        govResult,
        undefined,
        undefined,
        undefined,
        productAdmission.context,
      );

      // ── Net a: embed the fusion descriptor INTO the manifest BEFORE signing ──────
      // (Fuse B2 STEP A) The fuse fields (kind/provides/seam/capabilities) and the
      // .wasm sha256 are folded into the SIGNED manifest object so they are
      // tamper-evident: a host App Kernel verifies one signature over both the
      // governance facts AND the fusion contract. The standalone .fuse.json emitted
      // below is now just a convenience copy — the manifest's `fuse` block is the
      // authoritative, signed source of truth.
      const wasmSha256 = "sha256:" + createHash("sha256").update(Buffer.from(assembled.wasm)).digest("hex");
      const manifest = packageBuild
        ? {
            ...baseManifest,
            fuse: {
              schemaVersion: "fungi.fuse.v1",
              name,
              version: packageDescriptor.version ?? "0.0.0",
              kind: packageDescriptor.kind ?? "capability",
              // CBOR has no null. Omit only absent optional fields before signing;
              // the fuse loader already interprets their absence as no capability or seam.
              ...(packageDescriptor.provides != null ? { provides: packageDescriptor.provides } : {}),
              ...(packageDescriptor.seam != null ? { seam: packageDescriptor.seam } : {}),
              capabilities: packageDescriptor.capabilities ?? [],
              wasmSha256,
            },
          }
        : baseManifest;

      // Check delegation state before replacing any previous manifest.
      {
        const preflightProgram = await import("./packages/fungi/core/governance-revocation/host/program-signing.mjs");
        try {
          const preflightRoot = preflightProgram.delegatedGovernanceRoot(".");
          if (preflightProgram.hasProgramDelegation(preflightRoot)) preflightProgram.recordProgramDelegation(preflightRoot);
          else preflightProgram.assertProgramDelegationNotRemoved(".", outDir);
        } catch (e) {
          console.error("❌ FUNGI-KEY-010: " + e.message + " — stopping build (fail-closed).");
          process.exit(1);
        }
      }

      // Dual output (galerina-cbor-manifest-spec.md):
      //   .lmanifest      = Binary CBOR (RFC 8949) — signing target, DSS.wasm parses this
      //   .lmanifest.json = Pretty JSON — human inspection only
      // Keep the compiler's unsigned draft in memory. Only a successfully signed
      // manifest may be written, in every profile.
      const manifestJsonPath = outDir + "/" + name + ".lmanifest.json";
      const manifestJson = prettyManifest(manifest);

      // ── Real manifest signing (#108) — ZERO-TOUCH key lifecycle ──────────────
      // Stage A: Ed25519 (Node.js native crypto). Stage B: ML-DSA-65 (FIPS 204).
      // Delegated certificate signing is the default. Only an explicit development
      // or test profile may use an in-memory key when no delegation exists.
      let signingKeyId = process.env.GALERINA_SIGNING_KEY_ID;
      let signingKeyB64 = process.env.GALERINA_SIGNING_PRIVATE_KEY_B64;
      // #34 / 0102: the `keygen --hybrid` ceremony also persists the ML-DSA private half + an algorithm
      // tag (galerina.mjs:315,318). Declared with `let` in the SAME outer scope as the two key vars above
      // (NOT inside the try) so they remain in scope at the sign step (~1731). Default Ed25519 builds
      // leave signingMlDsaB64 undefined → useHybridManifestSig stays false → existing path byte-for-byte.
      let signingAlgorithm = process.env.GALERINA_SIGNING_ALGORITHM;          // "hybrid-ed25519-mldsa65" when minted by `keygen --hybrid`
      let signingMlDsaB64  = process.env.GALERINA_SIGNING_MLDSA_PRIVATE_KEY_B64;
      const buildProgram = await import("./packages/fungi/core/governance-revocation/host/program-signing.mjs");
      const buildRoot = buildProgram.delegatedGovernanceRoot(".");
      const automaticRunSigning = process.env[buildProgram.AUTOMATIC_RUN_SIGNING];
      let automaticMode;
      if (automaticRunSigning !== undefined) {
        try {
          automaticMode = buildProgram.automaticSigningMode(".");
          if (automaticMode !== automaticRunSigning) throw new Error("automatic signing mode changed during the build");
        } catch (e) {
          console.error("❌ FUNGI-KEY-010: automatic program signing failed (" + e.message + ") — stopping build (fail-closed).");
          process.exit(1);
        }
      }
      const delegatedBuild = buildProgram.hasProgramDelegation(buildRoot);
      {
        const { requiresRootSigningTrust } = await import("./governance/profile.mjs");
        if (!faithfulCompile && requiresRootSigningTrust()) {
          console.error("❌ FUNGI-EMIT-STUB: refusing to sign a non-faithful artifact with root-authorized trust — fail-closed.");
          process.exit(1);
        }
      }
      try {
        if (delegatedBuild) buildProgram.recordProgramDelegation(buildRoot);
        else buildProgram.assertProgramDelegationNotRemoved(".", outDir);
      } catch (e) {
        console.error("❌ FUNGI-KEY-010: " + e.message + " — stopping build (fail-closed).");
        process.exit(1);
      }
      const suppliedSigningCredentials = Boolean(signingKeyId || signingKeyB64 || signingMlDsaB64);
      const { requiresRootSigningTrust: buildRequiresRoot } = await import("./governance/profile.mjs");
      const ephemeralBuild = automaticMode === "ephemeral" ||
        (!delegatedBuild && automaticMode === undefined && !suppliedSigningCredentials && !buildRequiresRoot());
      if (ephemeralBuild) {
        try {
          const { resolveSigningProfile } = await import("./governance/profile.mjs");
          const mp = String(process.env.GALERINA_MANIFEST_PROFILE ?? "").trim().toLowerCase();
          if (!["", "dev", "development", "test", "off", "none", "default"].includes(mp)) {
            throw new Error("FUNGI-MANIFEST-PQ-REQUIRED: certified manifests require a hybrid signature");
          }
          const signedManifest = buildProgram.signEphemeralDevelopmentManifest(buildRoot, JSON.parse(manifestJson), {
            production: resolveSigningProfile().profile === "production", signingInput: manifestSigningInput,
          });
          if (!verifyManifestRoundTrip(signedManifest)) throw new Error("ephemeral manifest CBOR round-trip failed");
          const bytes = Buffer.from(serializeManifestCBOR(signedManifest));
          writeFileSync(outDir + "/" + name + ".lmanifest", bytes);
          writeFileSync(manifestJsonPath, JSON.stringify(signedManifest, null, 2));
          if (automaticMode === "ephemeral") {
            const { writeSync } = await import("node:fs");
            writeSync(3, JSON.stringify({
              publicKey: signedManifest.governanceSignature.publicKey,
              manifestSha256: createHash("sha256").update(bytes).digest("hex"),
            }));
            console.log("   🔐 Manifest signed with an in-memory development key for this run only (not valid in production)");
          } else {
            console.log("   🔐 Manifest signed with an in-memory development key; the private key was discarded (not valid in production)");
            console.log("   Development verification receipt (public): " +
              buildProgram.createDevelopmentReceipt(signedManifest.governanceSignature.publicKey, bytes));
          }
          signingKeyId = undefined;
          signingKeyB64 = undefined;
          signingMlDsaB64 = undefined;
        } catch (e) {
          console.error("❌ FUNGI-KEY-010: ephemeral development signing failed (" + e.message + ") — stopping build (fail-closed).");
          process.exit(1);
        }
      } else if (delegatedBuild) {
        try {
          const { resolveSigningProfileWarned } = await import("./governance/profile.mjs");
          const production = resolveSigningProfileWarned().profile === "production";
          const mp = String(process.env.GALERINA_MANIFEST_PROFILE ?? "").trim().toLowerCase();
          if (!["", "dev", "development", "test", "off", "none", "default"].includes(mp)) {
            throw new Error("FUNGI-MANIFEST-PQ-REQUIRED: certified manifests require a hybrid signature; the delegated program certificate service issues Ed25519 certificates");
          }
          const signedManifest = await buildProgram.signDelegatedManifest(buildRoot, JSON.parse(manifestJson), {
            production, signingInput: manifestSigningInput,
          });
          if (!verifyManifestRoundTrip(signedManifest)) throw new Error("delegated manifest CBOR round-trip failed");
          writeFileSync(outDir + "/" + name + ".lmanifest", Buffer.from(serializeManifestCBOR(signedManifest)));
          writeFileSync(manifestJsonPath, JSON.stringify(signedManifest, null, 2));
          console.log("   🔐 Manifest signed automatically through the delegated program certificate service (keyId: " +
            signedManifest.governanceSignature.keyId.slice(0, 8) + "...)");
          signingKeyId = undefined;
          signingKeyB64 = undefined;
          signingMlDsaB64 = undefined;
        } catch (e) {
          console.error("❌ FUNGI-KEY-010: delegated program signing failed (" + e.message + ") — stopping build (fail-closed).");
          process.exit(1);
        }
      } else {
      try {
        const kl = await import("./governance/key-lifecycle.mjs");
        const { resolveSigningProfileWarned } = await import("./governance/profile.mjs");
        resolveSigningProfileWarned();
        const assessment = kl.assessSigningKey({ rootDir: ".", profile: "production" });
        const { loadGovernanceRevocations } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
        const lifecycleGate = loadGovernanceRevocations(".");
        if (assessment?.diagnostics?.length > 0) console.log(kl.formatDiagnostics(assessment.diagnostics));
        if (lifecycleGate.lifecycleVerdict(assessment) !== 1) {
          console.error("❌ Refusing to sign (fail-closed) — resolve the FUNGI-KEY-* issue above and re-run.");
          process.exit(1);
        }
        // Only credentials explicitly supplied to this process are considered.
        // Persistent key files are never created or read by the build.
        const { assertSigningKeyBinding } = await import("./packages/fungi/core/governance-revocation/host/index.mjs");
        const finalGate = loadGovernanceRevocations(".");
        if (signingKeyId && finalGate.isRevoked(signingKeyId)) {
          console.error("❌ FUNGI-KEY-004 (error): signing key " + signingKeyId + " is REVOKED — refusing to sign.");
          process.exit(1);
        }
        if (!signingKeyId || !signingKeyB64) throw new Error("incomplete signing credentials");
        assertSigningKeyBinding(".", signingKeyId, signingKeyB64);
        await buildProgram.assertManifestAuthority(".", signingKeyId, true);
      } catch (klErr) {
        console.error("❌ FUNGI-KEY-010: key-lifecycle check failed (" + klErr?.message + ") — stopping build (fail-closed).");
        process.exit(1);
      }

      }

      // ── #34 / 0102: choose the manifest signature mode. Default = Ed25519 (byte-unchanged). ──────────
      // HYBRID IS DETECTED BY THE ML-DSA PRIVATE HALF, NOT the algorithm tag (Adv-2 guard): if the
      // ML-DSA half is present we MUST use it — a hybrid key can never silently sign classical-only just
      // because GALERINA_SIGNING_ALGORITHM was dropped. If the tag IS present it must agree, else fail-closed.
      const isHybridKey = !!signingMlDsaB64;
      if (isHybridKey && signingAlgorithm && signingAlgorithm !== "hybrid-ed25519-mldsa65") {
        console.error(`❌ FUNGI-MANIFEST-PQ-REQUIRED: an ML-DSA signing half is present but GALERINA_SIGNING_ALGORITHM='${signingAlgorithm}' is not 'hybrid-ed25519-mldsa65' — refusing to sign with an inconsistent key (fail-closed).`);
        process.exit(1);
      }
      // CERTIFIED MODE — FAIL-SECURE resolution (Adv-1 #3 / Adv-2 #4). `profile` (line 1699) is scoped to
      // the try above and only ever yields dev/production, so it can NEVER be "certified"; certified is a
      // dedicated opt-in keyed off GALERINA_MANIFEST_PROFILE. We do NOT do a raw `=== "certified"` (that is
      // the fail-OPEN string-compare the profile resolver was written to kill — a typo would silently drop
      // the PQ mandate). Instead: trim+lowercase; only an UNSET/empty value or an explicit off/dev token
      // relaxes; ANYTHING ELSE set (incl. "Certified ", "certifed", "strict") fail-secures to certified.
      const _mpRaw = String(process.env.GALERINA_MANIFEST_PROFILE ?? "").trim().toLowerCase();
      const _mpOff = new Set(["", "dev", "development", "test", "off", "none", "default"]);
      const certifiedMode = !_mpOff.has(_mpRaw);
      if (certifiedMode && _mpRaw !== "certified") {
        console.warn(`   ⚠️  FUNGI-MANIFEST-PROFILE-UNRECOGNIZED: GALERINA_MANIFEST_PROFILE='${process.env.GALERINA_MANIFEST_PROFILE}' is not recognized — fail-securing to certified (post-quantum signature REQUIRED). Set 'certified' or 'dev' explicitly.`);
      }
      // Certified MANDATES hybrid: a real classical-only key under certified is fail-closed (no PQ downgrade).
      // Gated on a key actually being present so a no-key dev/certified build still emits an (unsigned)
      // manifest that the production VERIFY gate already fail-closes on — existing production Ed25519 signing
      // WITHOUT GALERINA_MANIFEST_PROFILE is untouched.
      if (certifiedMode && signingKeyId && signingKeyB64 && !isHybridKey) {
        console.error("❌ FUNGI-MANIFEST-PQ-REQUIRED: the certified manifest profile requires a hybrid Ed25519+ML-DSA-65 signing key, " +
          "but the ML-DSA half (GALERINA_SIGNING_MLDSA_PRIVATE_KEY_B64) is missing. Refusing to emit a classical-only manifest (fail-closed, no PQ downgrade). " +
          "Run the offline ceremony: galerina keygen --hybrid, then re-build.");
        process.exit(1);
      }
      const useHybridManifestSig = isHybridKey;   // opt-in; default false → existing Ed25519 path, byte-for-byte

      if (signingKeyId && signingKeyB64) {
        try {
          if (!useHybridManifestSig) {
          const { sign: cryptoSign, createPrivateKey } = await import("node:crypto");
          const privateKeyPem = Buffer.from(signingKeyB64, "base64").toString("utf-8");
          const privateKey = createPrivateKey(privateKeyPem);

          // Sign the manifest without the governanceSignature field so verification
          // can reconstruct the exact same bytes by stripping the signature before checking.
          // Ed25519 uses deterministic signing — no external hash algorithm needed (RFC 8032).
          // VERSIONED signing (charter): we sign over RFC 8785 canonical JSON ("jcs"). Because that
          // form is representation-independent, the SAME bytes reconstruct from either the .json or the
          // decoded CBOR — which is what makes the authoritative CBOR self-verifiable (#67). The format
          // is named in the signature (`canon`) so this change never invalidates older "legacy" sigs.
          const signCanon = "jcs";
          const manifestObjForSigning = JSON.parse(manifestJson);
          const { governanceSignature: _placeholder, ...manifestWithoutSig } = manifestObjForSigning;
          const manifestBytesForSigning = manifestSigningInput(manifestWithoutSig, signCanon);
          const signature = cryptoSign(null, Buffer.from(manifestBytesForSigning), privateKey).toString("base64");

          // Update the .lmanifest.json with real signature
          const signedManifest = JSON.parse(manifestJson);
          signedManifest.governanceSignature = {
            algorithm: "Ed25519",  // Stage A; will be ML-DSA-65 (NIST FIPS 204) in Stage B
            keyId: signingKeyId,
            signature: signature,
            canon: signCanon,      // canonicalization of the signed bytes (RFC 8785 JCS) — verifiers dispatch on this
            signedAt: new Date().toISOString(),
          };

          writeFileSync(manifestJsonPath, JSON.stringify(signedManifest, null, 2));

          // #180: re-serialize the AUTHORITATIVE CBOR .lmanifest with the REAL Ed25519 signature.
          // Until now only the .json carried the signature; the CBOR (the on-disk manifest DSS.wasm
          // parses, the admission-gate artifact) kept the placeholder — i.e. the authoritative
          // artifact was effectively UNSIGNED while only the human-readable copy was signed. Write the
          // signed manifest to BOTH outputs so they agree and the CBOR is genuinely signed.
          try {
            if (verifyManifestRoundTrip(signedManifest)) {
              writeFileSync(`${outDir}/${name}.lmanifest`, Buffer.from(serializeManifestCBOR(signedManifest)));
            } else {
              writeFileSync(`${outDir}/${name}.lmanifest`, serializeManifest(signedManifest));
            }
            console.log(`   🔐 Manifest signed (Ed25519, keyId: ${signingKeyId.slice(0, 8)}...) — CBOR + JSON authoritative`);
          } catch (cborErr) {
            console.warn(`   ⚠️  Signed CBOR re-serialize failed (.json is signed; CBOR kept prior bytes): ${cborErr.message}`);
          }
          } else {
            // ── OPT-IN: HYBRID Ed25519 + ML-DSA-65 — REUSE the shipped signProofGraphHybrid (no new crypto) ──
            // Bind the EXACT manifest body (minus signature) into the SAME ProofGraph envelope the rd-0102
            // bench proves sound (10/10), sign it with BOTH halves, persist a self-describing v2 signature.
            const { createPrivateKey } = await import("node:crypto");
            // Dist-availability probe (Adv-1 #6): if the hybrid signer is absent we must NOT fall through to a
            // raw import stack trace. With a hybrid key in hand this is always fail-closed (intent is explicit).
            let cc;
            try {
              cc = await import(new URL("packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
              if (typeof cc.signProofGraphHybrid !== "function" || typeof cc.makeManifestEnvelope !== "function") {
                throw new Error("shipped dist does not export signProofGraphHybrid/makeManifestEnvelope");
              }
            } catch (distErr) {
              console.error(`❌ FUNGI-MANIFEST-PQ-REQUIRED: hybrid signing requested (ML-DSA key present) but the shipped hybrid signer is unavailable — fail-closed (build the compiler: npm run build): ${distErr.message}`);
              process.exit(1);
            }

            // Reconstruct the in-memory hybrid key pair from env material. signProofGraphHybrid expects the
            // Ed25519 private key as DER pkcs8 bytes (proof-graph.ts:722) and the ML-DSA half as raw bytes.
            // The env stores the Ed25519 key as base64(PKCS8 PEM) (keygen --hybrid, galerina.mjs:303/317).
            const edPrivPem = Buffer.from(signingKeyB64, "base64").toString("utf-8");
            const edPrivDer = createPrivateKey(edPrivPem).export({ type: "pkcs8", format: "der" });
            const keyPair = {
              keyId: signingKeyId,
              privateKey: new Uint8Array(edPrivDer),
              publicKey: new Uint8Array(0),                            // not consulted when signing
              algorithm: "hybrid-ed25519-mldsa65",
              mlDsaPrivateKey: new Uint8Array(Buffer.from(signingMlDsaB64, "base64")),
            };

            // Bind the manifest body hash over the SAME RFC 8785 JCS canon the Ed25519 path uses so the
            // bodyHash reconstructs identically on the verify side (build-verify & run-verify).
            const signCanon = "jcs";
            const manifestObjForSigning = JSON.parse(manifestJson);
            // Bump schemaVersion to v2 BEFORE hashing: the PERSISTED body is v2 (set on signedManifest
            // below), so the signed bodyHash must bind the v2 body — otherwise the verifier, which
            // re-derives the hash over the persisted v2 body, mismatches (caught by the E2E round-trip).
            // The signed body == the persisted body, minus the governanceSignature field.
            manifestObjForSigning.schemaVersion = "fungi.manifest.v2";
            const { governanceSignature: _ph, ...manifestWithoutSig } = manifestObjForSigning;
            const bodyHash = createHash("sha256").update(Buffer.from(manifestSigningInput(manifestWithoutSig, signCanon))).digest("hex");

            // EXACT envelope the bench signs (rd-0102 makeEnvelope): all-zero ExecutionSignature, one
            // effect-obligation carrying the bodyHash in `claim`, matching evidence so verified===true.
            // Only schemaVersion+flowName+signatureHash+verified+obligations are signed (proof-graph.ts:640-665);
            // generatedAt & evidence are EXCLUDED, so generatedAt is irrelevant — built for fidelity only.
            // SINGLE SOURCE OF TRUTH for this shape = cc.makeManifestEnvelope (proof-graph.ts); the
            // build-verify and run-admission branches reconstruct it via the SAME helper so they cannot drift.
            const envelope = cc.makeManifestEnvelope(bodyHash, manifest.generatedAt);
            const signedEnv = await cc.signProofGraphHybrid(envelope, keyPair);   // → v2, "<ed>|<mldsa>"

            // FAIL-CLOSED: the shipped signer falls back to Ed25519-only (v1) if it does not recognise the
            // key as hybrid (proof-graph.ts:714). Refuse to persist anything that is not a both-halves v2.
            if (!signedEnv.governanceSignature || signedEnv.governanceSignature.algorithm !== "fungi.gov.sig.v2"
                || !signedEnv.governanceSignature.signature.includes("|")) {
              console.error("❌ FUNGI-MANIFEST-PQ-REQUIRED: hybrid signing did not produce a v2 (both-half) signature — refusing to write a downgraded manifest (fail-closed).");
              process.exit(1);
            }

            const signedManifest = JSON.parse(manifestJson);
            // (c) VERSION BUMP — a persisted hybrid signature is a durable on-disk crypto fact (charter:
            // bump once a real signature persists). The Ed25519 default path stays fungi.manifest.v1.
            signedManifest.schemaVersion = "fungi.manifest.v2";
            signedManifest.governanceSignature = {
              algorithm: "Ed25519+ML-DSA-65",                        // hybrid, both required (NIST FIPS 204)
              sigAlgorithm: "fungi.gov.sig.v2",                        // envelope sig version — verifiers dispatch on this
              keyId: signingKeyId,
              canon: signCanon,                                      // body canon the bodyHash binds (RFC 8785 JCS)
              bodyHash: `sha256:${bodyHash}`,                        // explicit, audit-legible body binding (defence-in-depth only)
              signature: signedEnv.governanceSignature.signature,    // "<ed25519_b64url>|<mldsa_b64url>"
              signedAt: signedEnv.governanceSignature.signedAt,
            };

            writeFileSync(manifestJsonPath, JSON.stringify(signedManifest, null, 2));
            try {
              if (verifyManifestRoundTrip(signedManifest)) {
                writeFileSync(`${outDir}/${name}.lmanifest`, Buffer.from(serializeManifestCBOR(signedManifest)));
              } else {
                writeFileSync(`${outDir}/${name}.lmanifest`, serializeManifest(signedManifest));
              }
              console.log(`   🔐🛡️  Manifest signed HYBRID (Ed25519+ML-DSA-65, keyId: ${signingKeyId.slice(0, 8)}...) — v2, both halves required, CBOR + JSON authoritative`);
            } catch (cborErr) {
              // Hybrid intent → fail-closed (a PQ-signed .json with a stale CBOR would be an admission-gate mismatch).
              console.error(`❌ Signed hybrid CBOR re-serialize failed (fail-closed): ${cborErr.message}`);
              process.exit(1);
            }
          }
        } catch (err) {
          // FAIL-CLOSED when certified OR when a hybrid key is in use (Adv-2 #6): minting a PQ key is an
          // explicit intent that must never silently degrade to unsigned. Warn-and-continue ONLY for the
          // ordinary auto-provisioned dev Ed25519 key (default path, behaviour unchanged).
          if (certifiedMode || useHybridManifestSig) { console.error(`❌ Manifest signing failed (fail-closed): ${err.message}`); process.exit(1); }
          console.error("❌ Manifest signing failed (fail-closed): " + err.message);
          process.exit(1);
        }
      }

      // Refuse to report a successful build unless both published manifests
      // contain a real signature rather than the compiler's placeholder.
      try {
        const publishedJson = JSON.parse(readFileSync(manifestJsonPath, "utf8"));
        const publishedBytes = readFileSync(outDir + "/" + name + ".lmanifest");
        const { decodeCBOR: decodePublished } = await import(
          new URL("packages-ts/galerina-core-compiler/dist/manifest-generator.js", import.meta.url).href
        );
        let published;
        try { published = decodePublished(new Uint8Array(publishedBytes)).value; }
        catch { published = JSON.parse(publishedBytes.toString("utf8")); }
        for (const item of [published, publishedJson]) {
          const sig = item?.governanceSignature;
          if (item?.sourceHash !== manifest.sourceHash || item?.generatedAt !== manifest.generatedAt) {
            throw new Error("published manifest does not belong to this build");
          }
          if (!sig || typeof sig !== "object" || Array.isArray(sig) ||
              typeof sig.signature !== "string" || sig.signature.length === 0 ||
              sig.signature.startsWith("placeholder") ||
              JSON.stringify(sig).includes("placeholder:sha256:")) {
            throw new Error("manifest has no completed signature");
          }
        }
      } catch (e) {
        console.error("❌ FUNGI-KEY-010: refusing to publish an unsigned or placeholder manifest (" + e.message + ") — fail-closed.");
        process.exit(1);
      }

      // governance-impact.json (#63) — security surface area artifact per build
      // Summarises effects, invariants, domain guards, change class, resilience
      // Used by AI agents to self-assess proposals, and by CI to post PR comments.
      try {
        const { diffGovernance, flowShape } = await import(
          new URL("packages-ts/galerina-core-compiler/dist/governance-diff.js", import.meta.url).href
        );
        const impactArtifact = {
          schemaVersion: "fungi.governance-impact.v1",
          sourceFile: toRepoRelative(fungiFile),
          sourceHash: manifest.sourceHash,
          generatedAt: manifest.generatedAt,
          flowCount: parsed.flows.length,
          flows: parsed.flows.map(f => ({
            name: f.name,
            qualifier: f.qualifier,
            effects: f.declaredEffects,
            hasInvariant: (f.declaredEffects.length > 0) || false,
          })),
          surfaceArea: {
            totalEffects: parsed.flows.flatMap(f => f.declaredEffects).length,
            uniqueEffects: [...new Set(parsed.flows.flatMap(f => f.declaredEffects))],
            networkFlows: parsed.flows.filter(f => f.declaredEffects.some(e => e.startsWith("network"))).map(f => f.name),
            secretFlows: parsed.flows.filter(f => f.declaredEffects.some(e => e.includes("secret"))).map(f => f.name),
            mutationFlows: parsed.flows.filter(f => f.declaredEffects.some(e => e.includes(".write") || e.includes(".mutate"))).map(f => f.name),
          },
          proofObligationCount: manifest.proofObligations?.length ?? 0,
          derivedConstraintCount: manifest.derivedConstraints?.length ?? 0,
        };
        writeFileSync(`${outDir}/${name}.governance-impact.json`, JSON.stringify(impactArtifact, null, 2));
        console.log(`   ${outDir}/${name}.governance-impact.json (security surface area)`);
      } catch { /* non-fatal */ }
    } catch { /* manifest generation non-fatal */ }

    // ── Fusion descriptor (#175, design-doc §11) ─────────────────────────────
    // In package mode, emit <name>.fuse.json so a host App Kernel can FUSE this
    // package's governed .wasm at its declared seam, capability-bounded by its
    // manifest (admission-gate verified, deny-by-default). This is the contract
    // between a fusable package and the App Kernel — never a runtime middleware.
    //
    // Net a (Fuse B2): the AUTHORITATIVE, tamper-evident fuse contract now lives
    // INSIDE the signed .lmanifest (`fuse` block, embedded above before signing).
    // This standalone file is a convenience copy — the loader cross-checks it
    // against the signed manifest and prefers the manifest on any disagreement.
    // CG-4: no fusion descriptor without a manifest — a .fuse.json pointing at an
    // unminted .lmanifest is misleading residue (admission would fail-close anyway).
    if (packageBuild && mintManifest) {
      // Recompute defensively so this block stays valid even if the manifest
      // embedding above was skipped (e.g. manifest generation threw, non-fatal).
      const fuseWasmSha256 = "sha256:" + createHash("sha256").update(Buffer.from(assembled.wasm)).digest("hex");
      const fuseDescriptor = {
        schemaVersion: "fungi.fuse.v1",
        name,
        version: packageDescriptor.version ?? "0.0.0",
        kind: packageDescriptor.kind ?? "capability",
        provides: packageDescriptor.provides ?? null,
        seam: packageDescriptor.seam ?? null,
        capabilities: packageDescriptor.capabilities ?? [],
        artifacts: { wasm: `${name}.wasm`, manifest: `${name}.lmanifest` },
        wasmSha256: fuseWasmSha256,
        generatedAt: new Date().toISOString(),
      };
      writeFileSync(`${outDir}/${name}.fuse.json`, JSON.stringify(fuseDescriptor, null, 2));
      console.log(`   ${outDir}/${name}.fuse.json   (fusion descriptor — kind=${fuseDescriptor.kind}, seam=${fuseDescriptor.seam ?? "—"})`);
    }

    // ── //fungi: auto-refresh (R&D 0045) ── a package build refreshes the generated dependency
    // metadata across the package's sources by DEFAULT, so `galerina build --package` keeps every
    // //fungi: USES/USEDBY/IMPACT/COMPLEXITY block current (cross-file). Opt out with --no-refresh for
    // reproducible CI builds. Only //fungi: lines are touched — human // comments and code are never
    // modified. Scoped to the package's own source tree, so it never rewrites files elsewhere.
    if (packageBuild && !rest.includes("--no-refresh")) {
      const { results } = refreshGeneratedComments(dirname(fungiFile), { write: true });
      const changed = results.filter(r => r.changed && !r.blocked);
      const blocked = results.filter(r => r.blocked);
      if (changed.length > 0) {
        const flows = changed.reduce((n, r) => n + r.flows, 0);
        console.log(`   refreshed //fungi: metadata on ${flows} flow(s) in ${changed.length} file(s)  (--no-refresh to skip)`);
      }
      if (blocked.length > 0) {
        console.log(`   🔒 //fungi: refresh skipped on ${blocked.length} file(s) — SIGNED package src is never rewritten`);
      }
    }

    console.log(`✅ Compiled ${packageBuild ? packageDescriptor.name + " (package)" : fungiFile}`);
    console.log(`   ${outDir}/${name}.wasm  (${assembled.wasm.byteLength} bytes)`);
    console.log(`   ${outDir}/${name}.wat   (${wat.split("\n").length} lines)`);
    if (!packageBuild) {
      console.log(`\nRun with wasmtime:`);
      console.log(`   wasmtime --invoke main ${outDir}/${name}.wasm`);
    }
    return;
  }

  if (command === "run") {
    const invokeIdx = rest.indexOf("--invoke");
    const flowName = invokeIdx >= 0 ? rest[invokeIdx + 1] : "main";
    // Marshal CLI args to WASM i32. Bool literals → 1/0; numbers → themselves. Fail LOUDLY on
    // anything else — the old `.map(Number)` turned BOTH "true" and "false" into NaN→i32 0→false,
    // so a wrong-but-plausible Bool arg silently fizzled to `false` with no error (dogfooding #3).
    // MEM-R27 (gap 4.6/H13): marshal each argument by the flow's DECLARED parameter type, the
    // same way the governed path does. Before this, Number(a) admitted "" (0), "1.5" (1), "1e3",
    // "0x10" and any value beyond i32, which WebAssembly then wrapped (4294967300 became 4).
    // Now Int takes only a canonical decimal inside i32, Bool only true/false, Float/Float64/Double
    // only a plain finite decimal, and every other type is refused (use --governed). Rejected
    // argument text is never echoed (MEM-R20).
    const rawFlowMeta = (parsed.flows ?? []).find(f => f.name === flowName);
    const rawParamTypes = rawFlowMeta ? (rawFlowMeta.params ?? []).map(declaredRawParamType) : null;
    if (rawParamTypes !== null && rawParamTypes.some(t => t === "")) {
      console.error(`REFUSED: raw invoke parameter metadata for '${flowName}' is malformed; execution denied.`);
      process.exit(2);
    }
    // MEM-R30: every argument is admitted first, then the K3 verdicts fold (strong Kleene AND); the
    // first argument holding the folded verdict is reported. Only an all-ALLOW vector reaches WASM.
    const rawTexts = invokeIdx >= 0 ? rest.slice(invokeIdx + 2) : [];
    const rawDeclared = rawTexts.map((_, i) => (rawParamTypes !== null && i < rawParamTypes.length ? rawParamTypes[i] : ""));
    // S2 X-N1 exact arity is decided before any argument is admitted, so a surplus or missing argument
    // reports the arity refusal rather than a per-argument type verdict.
    if (rawParamTypes !== null && rawTexts.length !== rawParamTypes.length) {
      console.error(
        `REFUSED: raw invoke of '${flowName}' expected ${rawParamTypes.length} positional argument(s) ` +
        `but received ${rawTexts.length}; exact arity is required.`,
      );
      process.exit(2);
    }
    const rawResults = rawTexts.map((a, i) => {
      const declared = rawDeclared[i];
      const r = marshalRawInvokeArg(a, declared);
      return r;
    });
    const rawFold = foldInvokeArgVerdicts(rawResults);
    if (rawFold.verdict !== "ALLOW") {
      for (const line of rawInvokeRefusalLines(rawFold.reason, rawFold.index, rawDeclared[rawFold.index])) console.error(line);
      process.exit(2);
    }
    const args = rawResults.map((r) => r.value);

    // Raw pure WASM runs in a terminable worker. The owning host renews a passive
    // K3 lease from current sensor evidence while the guest executes; the worker
    // is terminated on refusal and its reservation is held until exit.
    const declaredReturn = (parsed.flows ?? []).find((f) => f.name === flowName)?.returnType ?? "";
    let invoked;
    try {
      const { runPassiveWasmInvoke } = await import("./packages/fungi/core/compute-pacing/passive-wasm-invoke.mjs");
      invoked = await runPassiveWasmInvoke({
        wasm: assembled.wasm,
        flowName,
        args,
        seedStrings: m.getInternedStrings(),
        declaredReturn,
      });
    } catch {
      console.error("REFUSED: raw WASM invocation requires current passive hardware ALLOW evidence and a clean worker exit.");
      process.exit(2);
    }
    if (invoked.ok !== true && invoked.kind === "missing") {
      const exported = Array.isArray(invoked.exports) ? invoked.exports : [];
      const declared = (parsed.flows ?? []).some(f => f.name === flowName);
      if (declared) {
        // The flow EXISTS in the source but is not a WASM export. Only pure flows (and effect-free
        // guarded flows, P9.4c) are exported (exportAllPure); effectful/secure flows (e.g. `console.log`)
        // run in the governed runtime, not the raw WASM --invoke surface (dogfooding #2).
        console.error(`Flow '${flowName}' exists but is NOT in the WASM --invoke surface — only pure flows (and effect-free guarded flows) are exported.`);
        console.error(`('${flowName}' is likely a secure/effectful flow; those run in the governed runtime, not raw WASM --invoke.)`);
        console.error(`→ Run it under governance:  galerina run ${fungiFile} --invoke ${flowName} --governed`);
        console.error(`Invokable here (raw WASM, pure only): ${exported.join(", ") || "(none)"}`);
      } else {
        console.error(`No flow named '${flowName}'. Invokable here: ${exported.join(", ") || "(none)"}`);
      }
      process.exit(1);
    }
    // S2 (closure path X-N1): exact arity on the raw WASM --invoke surface, as the governed path
    // already requires. A JS call into a WebAssembly export pads missing params with 0 and drops
    // extra ones, so a wrong-arity call used to run and could print a Success value. Refuse instead.
    if (invoked.ok !== true && invoked.kind === "arity") {
      const expected = Number.isSafeInteger(invoked.expected) ? invoked.expected : -1;
      console.error(
        `REFUSED: raw invoke of '${flowName}' expected ${expected} positional argument(s) ` +
        `but received ${args.length}; exact arity is required.`,
      );
      process.exit(2);
    }
    if (invoked.ok !== true) {
      console.error("REFUSED: raw WASM worker could not complete the invocation safely.");
      process.exit(2);
    }
    const rawOutput = invoked.raw;
    const rawNarrow = checkDeclaredIntegerResult(rawOutput, declaredReturn);
    if (rawNarrow !== null) {
      console.error(`REFUSED: raw result of '${flowName}' does not fit declared ${String(declaredReturn).trim()} (K3 DENY ${rawNarrow}); the value is not printed.`);
      process.exit(2);
    }
    console.log(invoked.display);
    return;
  }

  console.error(`Unknown command: ${command}. Run with --help.`);
  process.exit(1);
}

// ── MEM-R27 (gap 4.6/H13): raw WASM --invoke argument marshalling ─────────────────────────
// .fungi Int lowers to a WebAssembly i32, so the raw path admits only what that lane holds
// exactly. Each helper is pure and exported so the rules are pinned without spawning the CLI.
export const RAW_INVOKE_I32_MIN = -2147483648;
export const RAW_INVOKE_I32_MAX = 2147483647;
// Longest admitted Int text is "-2147483648" (11 chars); Float text is capped well above any
// value a person would type. Longer input is refused before any parsing.
export const RAW_INVOKE_MAX_ARG_CHARS = 64;
const RAW_INVOKE_INT_TEXT = /^-?(0|[1-9][0-9]*)$/u;
const RAW_INVOKE_FLOAT_TEXT = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/u;
// Float32/Float16 ride the f64 lane only as exact carriers (E5, provisional), so the raw path
// refuses them rather than hand an unrounded value to that lane.
const RAW_INVOKE_FLOAT_TYPES = new Set(["Float", "Float64", "Double"]);

/** Declared type of a "name: Type" parameter string, or "" when the metadata is malformed. */
export function declaredRawParamType(parameter) {
  const text = String(parameter);
  const separator = text.indexOf(":");
  if (separator <= 0) return "";
  const nameParts = text.slice(0, separator).trim().split(/\s+/);
  const name = nameParts[nameParts.length - 1] ?? "";
  const withMetadata = text.slice(separator + 1).trim();
  const type = withMetadata.split(/\s+source_from\s+/u, 1)[0]?.trim() ?? "";
  if (name === "" || type === "") return "";
  return type;
}

// ── MEM-R30 (gap 4.6/H13): one declared-type admission for raw --invoke AND --governed ─────
// Phillip's decision (2026-10-31): .fungi has 32-bit and 64-bit integers. Int is an alias of
// Int32 (checked i32, GIR type id 1); Int64/UInt64 are the existing 64-bit built-ins. Every CLI
// argument is admitted by its DECLARED type and yields a K3 verdict:
//   ALLOW   canonical text, exactly inside the declared range (value carried out-of-band);
//   DENY    malformed, out of range, or would wrap / round / truncate, or the surface cannot carry it;
//   UNKNOWN the declared type is missing or not recognised, or a needed part is absent.
// Verdicts fold with strong Kleene AND (min, DENY < UNKNOWN < ALLOW); only ALLOW runs. A verdict
// is never encoded inside an integer value; where one crosses as a byte it uses the K3 wire
// (ALLOW 0x01, DENY 0xFF, UNKNOWN 0x80).
export const K3_ARG_ORDER = Object.freeze({ DENY: -1, UNKNOWN: 0, ALLOW: 1 });
export const K3_ARG_WIRE = Object.freeze({ ALLOW: 0x01, DENY: 0xff, UNKNOWN: 0x80 });
/** Exact inclusive ranges, as bigint, for every integer width the CLI can name. */
export const INVOKE_INTEGER_RANGES = Object.freeze({
  Int: Object.freeze([-(2n ** 31n), 2n ** 31n - 1n]),
  Int32: Object.freeze([-(2n ** 31n), 2n ** 31n - 1n]),
  Int8: Object.freeze([-128n, 127n]),
  Int16: Object.freeze([-32768n, 32767n]),
  UInt8: Object.freeze([0n, 255n]),
  Byte: Object.freeze([0n, 255n]),
  UInt16: Object.freeze([0n, 65535n]),
  UInt32: Object.freeze([0n, 2n ** 32n - 1n]),
  Int64: Object.freeze([-(2n ** 63n), 2n ** 63n - 1n]),
  UInt64: Object.freeze([0n, 2n ** 64n - 1n]),
});
const INVOKE_I64_TYPES = new Set(["Int64", "UInt64"]);
// What each surface can carry exactly. Raw WASM: i32 lane for Int/Int32, i64 lane (bigint) for
// Int64. UInt64 has no signed-free raw lane yet and the narrow widths have no raw lowering pin.
const RAW_INTEGER_TYPES = new Set(["Int", "Int32", "Int64"]);
const GOVERNED_INTEGER_TAGS = Object.freeze({ Int: "int", Int32: "int", Int64: "int64", UInt64: "uint64" });
// A syntactically well-formed declared type the surface does not carry is DENY (known, refused);
// anything else (empty, garbage) is UNKNOWN.
const INVOKE_DECLARED_TYPE_TEXT = /^[A-Z][A-Za-z0-9_]*(<.+>)?$/u;

/** K3 verdict (ALLOW/DENY/UNKNOWN) as its one-byte wire value. Never an integer argument value. */
export function k3ArgVerdictWire(verdict) {
  return Object.hasOwn(K3_ARG_WIRE, verdict) ? K3_ARG_WIRE[verdict] : K3_ARG_WIRE.UNKNOWN;
}

/**
 * Admit canonical integer text for a declared integer width. Returns
 * { verdict: "ALLOW", value: bigint } or { verdict: "DENY"|"UNKNOWN", reason }. Never uses Number.
 * Reasons: INT_NOT_TEXT / INT_TYPE_UNKNOWN (UNKNOWN), INT_TOO_LONG / INT_MALFORMED / INT_RANGE (DENY).
 */
export function admitIntegerText(text, declaredType) {
  const type = typeof declaredType === "string" ? declaredType.trim() : "";
  const range = Object.hasOwn(INVOKE_INTEGER_RANGES, type) ? INVOKE_INTEGER_RANGES[type] : undefined;
  if (range === undefined) return { verdict: "UNKNOWN", reason: "INT_TYPE_UNKNOWN" };
  if (typeof text !== "string") return { verdict: "UNKNOWN", reason: "INT_NOT_TEXT" };
  if (text.length > RAW_INVOKE_MAX_ARG_CHARS) return { verdict: "DENY", reason: "INT_TOO_LONG" };
  if (!RAW_INVOKE_INT_TEXT.test(text) || text === "-0") return { verdict: "DENY", reason: "INT_MALFORMED" };
  // Longest in-range text is "18446744073709551615" / "-9223372036854775808" (20 chars).
  if (text.length > 20) return { verdict: "DENY", reason: "INT_RANGE" };
  const value = BigInt(text);
  if (value < range[0] || value > range[1]) return { verdict: "DENY", reason: "INT_RANGE" };
  return { verdict: "ALLOW", value };
}

/**
 * The ONE declared-type argument admission shared by raw --invoke ("raw") and --governed
 * ("governed"). Returns { ok, verdict, value? , reason? }: ok is true exactly when verdict is ALLOW.
 * Raw values: i32 lane → number, i64 lane → bigint, Bool → 1/0, Float → number. Governed values
 * are tagged interpreter values. Reasons are RAW_ARG_* / GOV_ARG_* and never carry the text.
 */
export function admitInvokeArg(text, declaredType, surface) {
  const P = surface === "governed" ? "GOV_ARG_" : "RAW_ARG_";
  const deny = (r) => ({ ok: false, verdict: "DENY", reason: P + r });
  const unknown = (r) => ({ ok: false, verdict: "UNKNOWN", reason: P + r });
  const allow = (value) => ({ ok: true, verdict: "ALLOW", value });
  if (surface !== "raw" && surface !== "governed") return { ok: false, verdict: "UNKNOWN", reason: "ARG_SURFACE_UNKNOWN" };
  if (typeof text !== "string") return unknown("NOT_TEXT");
  if (text.length > RAW_INVOKE_MAX_ARG_CHARS && !(surface === "governed" && declaredType === "String")) return deny("TOO_LONG");
  const type = typeof declaredType === "string" ? declaredType.trim() : "";
  if (type === "") return unknown("TYPE_UNKNOWN");
  if (type === "Bool") {
    if (text !== "true" && text !== "false") return deny("MALFORMED");
    return allow(surface === "raw" ? (text === "true" ? 1 : 0) : { __tag: "bool", value: text === "true" });
  }
  if (Object.hasOwn(INVOKE_INTEGER_RANGES, type)) {
    const carried = surface === "raw" ? RAW_INTEGER_TYPES.has(type) : Object.hasOwn(GOVERNED_INTEGER_TAGS, type);
    const r = admitIntegerText(text, type);
    if (r.verdict === "DENY") {
      if (r.reason === "INT_RANGE") return deny(surface === "raw" ? (INVOKE_I64_TYPES.has(type) ? "I64_RANGE" : "I32_RANGE") : "RANGE");
      return deny(r.reason === "INT_TOO_LONG" ? "TOO_LONG" : "MALFORMED");
    }
    if (r.verdict !== "ALLOW") return unknown("TYPE_UNKNOWN");
    if (!carried) return deny("TYPE_UNSUPPORTED");
    if (surface === "raw") return allow(INVOKE_I64_TYPES.has(type) ? r.value : Number(r.value));
    const tag = GOVERNED_INTEGER_TAGS[type];
    return allow({ __tag: tag, value: tag === "int" ? Number(r.value) : r.value });
  }
  if (surface === "raw" && RAW_INVOKE_FLOAT_TYPES.has(type)) {
    if (!RAW_INVOKE_FLOAT_TEXT.test(text)) return deny("MALFORMED");
    const f = Number(text);
    if (!Number.isFinite(f)) return deny("MALFORMED");
    return allow(Object.is(f, -0) ? 0 : f);
  }
  if (surface === "governed" && type === "String") return allow({ __tag: "string", value: text });
  if (INVOKE_DECLARED_TYPE_TEXT.test(type)) return deny("TYPE_UNSUPPORTED");
  return unknown("TYPE_UNKNOWN");
}

/** Raw --invoke marshal (MEM-R27 API kept): the shared admission on the "raw" surface. */
export function marshalRawInvokeArg(text, declaredType) {
  return admitInvokeArg(text, declaredType, "raw");
}

/**
 * Strong Kleene AND over per-argument verdicts: the minimum (DENY < UNKNOWN < ALLOW). Returns
 * { verdict, index, reason } naming the first argument that holds the folded verdict; an empty
 * vector is ALLOW (arity is checked separately). A malformed entry counts as UNKNOWN.
 */
export function foldInvokeArgVerdicts(results) {
  let verdict = "ALLOW";
  let index = -1;
  let reason = "";
  const list = Array.isArray(results) ? results : [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const v = r !== null && typeof r === "object" && Object.hasOwn(K3_ARG_ORDER, r.verdict) ? r.verdict : "UNKNOWN";
    const ok = v === "ALLOW" && r.ok === true;
    const eff = ok ? "ALLOW" : (v === "ALLOW" ? "UNKNOWN" : v);
    if (K3_ARG_ORDER[eff] < K3_ARG_ORDER[verdict]) {
      verdict = eff;
      index = i;
      reason = typeof r?.reason === "string" ? r.reason : "ARG_VERDICT_MALFORMED";
    }
  }
  if (!Array.isArray(results)) return { verdict: "UNKNOWN", index: 0, reason: "ARG_VECTOR_ABSENT" };
  return { verdict, index, reason };
}

/** Governed refusal line: position, parameter, declared type, K3 verdict and reason; never the text. */
export function governedRefusalLine(verdict, reason, index, name, type) {
  return `REFUSED: governed argument #${index + 1} for parameter '${name}' declared ${type} is invalid; the governed CLI cannot marshal declared type ${type}: K3 ${verdict} (${reason}); ` +
    `execution denied (the value is not echoed).`;
}

/**
 * Narrowing guard for a result whose declared return type is an integer width: returns null when the
 * value fits exactly (or the declared type is not an integer width), else a DENY reason. Accepts a raw
 * WASM number/bigint or a tagged interpreter value. A 64-bit value is never truncated into Int/Int32.
 */
export function checkDeclaredIntegerResult(value, declaredReturn) {
  const type = typeof declaredReturn === "string" ? declaredReturn.trim() : "";
  if (!Object.hasOwn(INVOKE_INTEGER_RANGES, type)) return null;
  let payload = value;
  if (payload !== null && typeof payload === "object") {
    if (!["int", "int64", "uint64", "byte"].includes(payload.__tag)) return null; // errors / void render as before
    payload = payload.value;
  }
  let big;
  if (typeof payload === "bigint") big = type === "UInt64" ? BigInt.asUintN(64, payload) : payload;
  else if (typeof payload === "number" && Number.isSafeInteger(payload)) big = BigInt(payload);
  else return "RESULT_NOT_EXACT_INTEGER";
  const [lo, hi] = INVOKE_INTEGER_RANGES[type];
  return big < lo || big > hi ? "RESULT_RANGE" : null;
}
/** Operator-facing refusal lines. They name the argument by position and never echo its text. */
export function rawInvokeRefusalLines(reason, index, declaredType) {
  const pos = `invoke argument #${index + 1}`;
  const type = typeof declaredType === "string" ? declaredType.trim() : "";
  if (reason === "RAW_ARG_TYPE_UNKNOWN") {
    return [
      `\n  ✗ ${pos} has no recognised declared type (K3 UNKNOWN, the value is not echoed).`,
      `    The raw path fails closed when a parameter type is missing or not recognised.\n`,
    ];
  }
  if (reason === "RAW_ARG_I64_RANGE") {
    const [lo, hi] = INVOKE_INTEGER_RANGES[type] ?? INVOKE_INTEGER_RANGES.Int64;
    return [
      `\n  ✗ ${pos} is not a valid ${type || "Int64"}: the range is ${lo} to ${hi} (K3 DENY, the value is not echoed).`,
      `    Values outside that range are refused instead of wrapping or rounding.\n`,
    ];
  }
  if (reason === "RAW_ARG_I32_RANGE") {
    return [
      `\n  ✗ ${pos} is not a valid Int or Bool: Int is a 32-bit integer from ${RAW_INVOKE_I32_MIN} to ${RAW_INVOKE_I32_MAX} (the value is not echoed).`,
      `    Values outside that range are refused instead of wrapping.\n`,
    ];
  }
  if (reason === "RAW_ARG_TYPE_UNSUPPORTED") {
    return [
      `\n  ✗ ${pos} is for a parameter the raw WASM path cannot marshal (the value is not echoed).`,
      `    Only Int, Int32, Int64, Bool, Float, Float64 and Double are admitted here; use --governed for other types.\n`,
    ];
  }
  if (RAW_INVOKE_FLOAT_TYPES.has(type)) {
    return [
      `\n  ✗ ${pos} is not a valid Float (the value is not echoed).`,
      `    Pass a plain decimal such as 2.5 or -3; exponents, hex, NaN and Infinity are refused.\n`,
    ];
  }
  return [
    `\n  ✗ ${pos} is not a valid Int or Bool (the value is not echoed).`,
    `    Pass a plain decimal integer (e.g. 42, -3) or a Bool literal (true / false).\n`,
  ];
}

// -- MEM-R30b (gap 4.6/H13): integer-width narrowing is refused before any module is built -----------
// The type checker reports an Int64 value flowing into an Int slot as an ADVISORY FUNGI-TYPE-002 / 005 /
// 008, so plain `check` passed it, raw `run --invoke` only failed late inside wabt validation, and the
// Int / Int32 alias was itself reported as a mismatch. Phillip's decision (2026-10-31): narrowing 64-to-32
// is checked and refuses. TypeScript is frozen, so galerina.mjs classifies each integer-width checker
// diagnostic from the checker's own pinned message shapes:
//   ALIAS      Int vs Int32: one type (Int is an alias of Int32, checked i32), not an error;
//   NARROWING  the source range is NOT inside the target range (Int64 -> Int, UInt64 -> Int64,
//              Int64 -> UInt64, Int32 -> Int16, ...): K3 DENY, fails closed in every profile, on
//              check, build and run alike, with FUNGI-INT-NARROW-001;
//   WIDENING   the source range is inside the target range: left in the checker's advisory class.
// A diagnostic whose two types are not both known integer widths, or whose message is not one of the three
// pinned shapes, is NOT classified (null) and keeps its existing treatment: nothing is silently relaxed.
// The refusal names the types and the site (assignment / argument / return), never a value.
export const INT_WIDTH_ALIAS = Object.freeze({ Int: "Int32" });
export const INT_NARROW_CODE = "FUNGI-INT-NARROW-001";
const INT_WIDTH_NAME = "([A-Z][A-Za-z0-9_]*)";
export const INT_WIDTH_MESSAGE_SHAPES = Object.freeze({
  "FUNGI-TYPE-002": Object.freeze({
    re: new RegExp(`^Cannot assign '${INT_WIDTH_NAME}' to '${INT_WIDTH_NAME}'\\.`, "u"), from: 1, to: 2, site: "assignment" }),
  "FUNGI-TYPE-005": Object.freeze({
    re: new RegExp(`^Argument [1-9][0-9]* to '[^']*' expects '${INT_WIDTH_NAME}' but received '${INT_WIDTH_NAME}'\\.`, "u"),
    from: 2, to: 1, site: "argument" }),
  "FUNGI-TYPE-008": Object.freeze({
    re: new RegExp(`^Flow declares return type '${INT_WIDTH_NAME}' but this return expression has type '${INT_WIDTH_NAME}'\\.`, "u"),
    from: 2, to: 1, site: "return" }),
});

/** The canonical integer width a type name denotes (Int -> Int32), or undefined when it is not one. */
export function normalizeIntegerWidth(type) {
  if (typeof type !== "string") return undefined;
  const name = Object.hasOwn(INT_WIDTH_ALIAS, type) ? INT_WIDTH_ALIAS[type] : type;
  return Object.hasOwn(INVOKE_INTEGER_RANGES, name) ? name : undefined;
}

/** The integer-width pair a checker diagnostic names, or null when it is not one of the pinned shapes. */
export function integerWidthTypePair(d) {
  if (d === null || typeof d !== "object") return null;
  if (typeof d.code !== "string") return null;
  // Audit #07: prefer structured source/destination type metadata from type-checker over prose parsing.
  const tm = d.typeMismatch;
  if (tm !== null && typeof tm === "object"
      && typeof tm.fromType === "string" && typeof tm.toType === "string"
      && (tm.site === "assignment" || tm.site === "argument" || tm.site === "return")) {
    const normalizedFrom = normalizeIntegerWidth(tm.fromType);
    const normalizedTo = normalizeIntegerWidth(tm.toType);
    if (normalizedFrom === undefined || normalizedTo === undefined) return null;
    return { from: tm.fromType, to: tm.toType, normalizedFrom, normalizedTo, site: tm.site };
  }
  if (typeof d.message !== "string") return null;
  const shape = Object.hasOwn(INT_WIDTH_MESSAGE_SHAPES, d.code) ? INT_WIDTH_MESSAGE_SHAPES[d.code] : undefined;
  if (shape === undefined) return null;
  const match = shape.re.exec(d.message);
  if (match === null) return null;
  const from = match[shape.from];
  const to = match[shape.to];
  const normalizedFrom = normalizeIntegerWidth(from);
  const normalizedTo = normalizeIntegerWidth(to);
  if (normalizedFrom === undefined || normalizedTo === undefined) return null;
  return { from, to, normalizedFrom, normalizedTo, site: shape.site };
}

/** "ALIAS" | "NARROWING" | "WIDENING" for an integer-width checker diagnostic, else null. */
export function classifyIntegerWidthDiagnostic(d) {
  const pair = integerWidthTypePair(d);
  if (pair === null) return null;
  if (pair.normalizedFrom === pair.normalizedTo) return "ALIAS";
  const [fromLo, fromHi] = INVOKE_INTEGER_RANGES[pair.normalizedFrom];
  const [toLo, toHi] = INVOKE_INTEGER_RANGES[pair.normalizedTo];
  return fromLo >= toLo && fromHi <= toHi ? "WIDENING" : "NARROWING";
}

/** One fail-closed FUNGI-INT-NARROW-001 (K3 DENY INT_NARROWING) per narrowing checker ERROR. */
export function integerNarrowingDiagnostics(diagnostics) {
  const out = [];
  for (const d of Array.isArray(diagnostics) ? diagnostics : []) {
    if (d === null || typeof d !== "object" || d.severity !== "error") continue;
    if (classifyIntegerWidthDiagnostic(d) !== "NARROWING") continue;
    const pair = integerWidthTypePair(d);
    out.push({
      code: INT_NARROW_CODE,
      severity: "error",
      verdict: "DENY",
      reason: "INT_NARROWING",
      sourceCode: d.code,
      message: `K3 DENY INT_NARROWING: a ${pair.from} value used as ${pair.to} (${pair.site}, ${d.code}) is refused; ` +
        `${pair.from} does not fit ${pair.to}, and narrowing is never implicit (no wrap, no truncation).`,
      location: d.location,
    });
  }
  return out;
}

/** Checker diagnostics minus the Int/Int32 alias pairs and the narrowing pairs (those are re-reported above). */
export function withoutIntegerWidthHandled(diagnostics) {
  return (Array.isArray(diagnostics) ? diagnostics : []).filter((d) => {
    const c = classifyIntegerWidthDiagnostic(d);
    return c !== "ALIAS" && c !== "NARROWING";
  });
}

// Strict diagnostics only. These never run the program being inspected.
// Build the small pure policy in memory. Verify both representations before
// instantiation so a missing policy or an assembler stub cannot relax a check.
export async function strictExitPolicy(m) {
  const exits = await loadExitPolicy(m, "strict-exits.fungi",
    "de8e78240cd7bf1e1bce3827162e5785f37fa0d4b7abb66d471a1d291e3b8a12",
    "b063716bd9037a1f83484068cc151a4d6b3171f60833c2aaedeb1fce3465f661");
  if (!exits.ok) return { ok: false };
  const verdicts = await loadExitPolicy(m, "verdict-exits.fungi",
    "4b314e26bfe59b760f02a8a5a5e090c3c18adcb46ba36ce34c52517619c822ed",
    "d78e831d3d8bc0a369196f00edbc8f992b45ab7c3980193d821e09e8719f01d3");
  if (!verdicts.ok || typeof verdicts.rules.exitVerdictFact !== "function") return { ok: false };
  const signed = await loadExitPolicy(m, "signed-exits.fungi",
    "431b5a157cbf8fe9b4689f2124fd9e9fcafe3652a17aa5d7c25b2f190ebbdf32",
    "25867b7fbeb62de51ed3cc18f6e81bfe5857c0576e25ad7a4f6ed0e8e3ef78b3");
  if (!signed.ok || typeof signed.rules.exitSignedFact !== "function") return { ok: false };
  const enforcement = await loadExitPolicy(m, "enforcement-exits.fungi",
    "b42a5866c77155bf6cb15afd9e3c4a3d737b21ba68a1ac70b60ecb15ff2b7b3a",
    "0bdb799393ec12ed4f825af5650357640fc9781ef8424be5e02120749ca4565e");
  if (!enforcement.ok || !["exitGuardFact","exitAuthorityFact","exitCarrierFact"].every(
    key => typeof enforcement.rules[key] === "function")) return { ok: false };
  const { exitGuardFact, exitAuthorityFact, exitCarrierFact } = enforcement.rules;
  const bound = await loadExitPolicy(m, "bound-exits.fungi",
    "69087421375d80f2a905d75a13bce90ec1e1aa8c76a5856a85cb05ac6f7eaf0c",
    "c40e0863f2bb70ba07462270fe45fc702dd75a59610f5e5aa8711061e453f70f");
  if (!bound.ok || typeof bound.rules.exitBindingFact !== "function" ||
      typeof bound.rules.exitCallerFact !== "function") return { ok: false };
  const contract = new URL("packages/fungi/core/strict-exits/required-exports.json", import.meta.url);
  if (!existsSync(contract)) return { ok: false };
  const info = lstatSync(contract);
  if (!info.isFile() || info.size > 16384) return { ok: false };
  const data = readFileSync(contract, "utf8").replaceAll("\r\n", "\n");
  if (createHash("sha256").update(data).digest("hex") !==
      "7e5b4ed92fef3bf67b8461f47bb24f38ed6a5332d67373fdcc8d61b43f541a00") return { ok: false };
  // Decode only the reviewed bytes. Module identities are relative to this compiler.
  const contracts = JSON.parse(data,(_key,value) => Object.freeze(value));
  const root = dirname(fileURLToPath(import.meta.url));
  const requiredExports = file => {
    if (typeof file !== "string" || !file.length) return [];
    const key = relative(root,resolve(file)).split(sep).join("/");
    if (process.platform === "win32") return contracts.filter(row => row.module.toLowerCase() === key.toLowerCase());
    return contracts.filter(row => row.module === key);
  };
  return { ok: true, rules: { ...exits.rules, exitVerdictFact: verdicts.rules.exitVerdictFact,
    exitSignedFact: signed.rules.exitSignedFact, exitGuardFact, exitAuthorityFact, exitCarrierFact,
    exitBindingFact: bound.rules.exitBindingFact, exitCallerFact: bound.rules.exitCallerFact,
    requiredExports } };
}

async function loadExitPolicy(m, name, sourceDigest, wasmDigest) {
  const file = new URL("packages/fungi/core/strict-exits/src/" + name, import.meta.url);
  if (!existsSync(file)) return { ok: false };
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 16384) return { ok: false };
  const policy = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const sha = bytes => createHash("sha256").update(bytes).digest("hex");
  if (sha(policy) !== sourceDigest) return { ok: false };
  const p = m.parseProgram(policy, name, { requireVersionHeader: true });
  if (p.diagnostics.length || m.checkTypes(p.ast).diagnostics.length) return { ok: false };
  const fx = m.checkEffects(p.flows, p.ast, "production", true);
  if (fx.some(f => f.qualifier !== "pure" || f.observedEffects.length || f.diagnostics.length)) return { ok: false };
  const { gir } = m.emitGIR(p.ast, p.flows, fx);
  const wat = m.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true);
  const result = await m.assembleWAT(m.renderWAT(wat));
  if (!result.valid || result.diagnostics.length) return { ok: false };
  if (sha(result.wasm) !== wasmDigest) return { ok: false };
  const module = new WebAssembly.Module(result.wasm);
  if (WebAssembly.Module.imports(module).length) return { ok: false };
  return { ok: true, rules: new WebAssembly.Instance(module).exports };
}

const exitChildren = n => n?.children ?? [];
const exitFlows = ast => exitChildren(ast).filter(n => /^(?:flowDecl|\w+FlowDecl)$/.test(n.kind));
function exitIssue(key, node, message, evidence = -1) {
  const location = node?.location ?? node ?? { line: 1, column: 1 };
  const state = evidence === -1 ? "DENY" : "UNKNOWN";
  return { code: "FUNGI-EXIT-" + key, severity: "error", location, evidence, exit: -1,
    message: location.line + "." + location.column + " " + message + " [" + state + ", exit -1]" };
}

// These are the three signed Verdict encodings emitted by Fungi. An Int
// observation is a different type and must be converted in the source flow.
function exitVerdictLiteral(n, type) {
  if (type !== "Verdict" || n?.kind !== "memberExpr") return "";
  const c = exitChildren(n);
  if (c.length !== 1 || c[0]?.kind !== "identifier" || c[0].value !== "Verdict" || exitChildren(c[0]).length) return "";
  return exitVerdictWire(n.value);
}

function exitVerdictWire(name) {
  switch (name) {
    case "Allow": return "1";
    case "Deny": return "-1";
    case "Unknown": return "-128";
    default: return "";
  }
}

// An unverified expression in a refusal position must not be treated as a denial.
// Compare syntax without executing calls or substituting untrusted bindings.
function exitRefusalFact(n, resultType, records) {
  const c = exitChildren(n);
  switch (n?.kind) {
    case "identifier": return n.value === "None" && /^Option<.+>$/.test(resultType) ? 1 : 0;
    case "numberLiteral": return Number(n.value) === 0 ? 1 : -1;
    case "boolLiteral": return n.value === "false" ? 1 : -1;
    case "stringLiteral": return ['"deny"', '"ambig"'].includes(n.value) ? 1 : 0;
    case "unaryExpr": return n.value === "-" && c[0]?.kind === "numberLiteral" && c[0].value === "1" ? 1 : 0;
    case "binaryExpr": return n.value === "-" && c.length === 2 && c.every((a,i) => a.kind === "numberLiteral" && a.value === String(i)) ? 1 : 0;
    case "callExpr": {
      if (n.value === "Err" && c.length === 1 && /^Result<.+>$/.test(resultType)) return 1;
      if (n.value !== "#record" || c.length !== 2 || !records?.has(resultType)) return 0;
      // Only the exact absent-slot representation is provably inert. Additional
      // fields, computed expressions and a nonzero payload need separate proof.
      const [tag, payload] = c;
      const absent = exitChildren(tag), data = exitChildren(payload);
      if (tag.value !== "present" || payload.value !== "value" || absent.length !== 1 || data.length !== 1) return 0;
      if (absent[0].kind !== "boolLiteral" || absent[0].value !== "false") return 0;
      return data[0].kind === "numberLiteral" && data[0].value === "0" ? 1 : 0;
    }
    default: return 0;
  }
}

// Adapt an exact terminal value or a pair of explicit comparisons. Fungi
// decides which intervals, operators and refusal exits constitute proof.
// Never pass an out-of-carrier number through the Wasm i32 conversion.
const signedExitWidth = type => type === "Int8" ? 8 : type === "Int16" ? 16 : 0;
function exitInteger(n) {
  const c = exitChildren(n);
  if (n?.kind === "binaryExpr" && exitRefusalFact(n) === 1) return -1;
  const negative = n?.kind === "unaryExpr" && n.value === "-" && c.length === 1;
  const digit = negative ? c[0] : n;
  if (digit?.kind !== "numberLiteral" || exitChildren(digit).length || !/^(0|[1-9]\d{0,9})$/.test(digit.value)) return "";
  const value = Number(digit.value) * (negative ? -1 : 1);
  if (!Number.isSafeInteger(value) || value < -2147483648 || value > 2147483647) return "";
  return value;
}

function signedExitReader(flow, type, rules) {
  const width = signedExitWidth(type);
  const fact = rules.exitSignedFact;
  const unknown = () => fact(width,0,0,0,0,0,0,0);
  const body = exitChildren(flow).filter(n => n.kind === "block");
  const rows = body.length === 1 ? exitChildren(body[0]) : [];
  const param = new Map();
  for (const n of exitChildren(flow)) {
    if (n.kind !== "paramDecl") continue;
    const name = n.value.split(":")[0].trim();
    param.set(name,!param.has(name) && exitChildren(n).length === 1 && exitChildren(n)[0].value === type);
    continue;
  }
  const comparison = new Map([["<",1],[">",2],[">=",3],["<=",4]]);
  function returned(node) {
    const c = exitChildren(node);
    if (node?.kind === "returnStmt" && c.length === 1) return c[0];
    return false;
  }
  function arm(row) {
    const c = exitChildren(row), block = exitChildren(c[1]);
    if (row?.kind !== "ifStmt" || c.length !== 2 || c[1].kind !== "block" || block.length !== 1) return false;
    return returned(block[0]);
  }
  function guards(value, form, a, b, left, right) {
    const ca = exitChildren(a), cb = exitChildren(b);
    if (a?.kind !== "binaryExpr" || b?.kind !== "binaryExpr" || ca.length !== 2 || cb.length !== 2) return unknown();
    const same = n => n.kind === "identifier" && n.value === value.value && !exitChildren(n).length;
    if (!same(ca[0]) || !same(cb[0])) return unknown();
    const lo = exitInteger(ca[1]), hi = exitInteger(cb[1]);
    const l = exitInteger(left), r = exitInteger(right);
    if ([lo,hi,l,r].includes("") || !comparison.has(a.value) || !comparison.has(b.value)) return unknown();
    return fact(width,form,lo,hi,comparison.get(a.value),comparison.get(b.value),l,r);
  }
  return value => {
    const literal = exitInteger(value);
    if (literal !== "") return fact(width,1,literal,literal,0,0,0,0);
    if (value?.kind !== "identifier" || exitChildren(value).length || !param.get(value.value)) return unknown();
    const [a,b,last] = rows;
    const first = exitChildren(a)[0];
    if (rows.length === 3 && returned(last) === value) {
      return guards(value,2,first,exitChildren(b)[0],arm(a),arm(b));
    }
    if (rows.length !== 2 || first?.kind !== "binaryExpr" || exitChildren(first).length !== 2) return unknown();
    const [x,y] = exitChildren(first);
    if (first.value === "||" && returned(b) === value) return guards(value,3,x,y,arm(a),arm(a));
    if (first.value === "&&" && arm(a) === value) return guards(value,4,x,y,returned(b),returned(b));
    return unknown();
  };
}

function inspectExitTokens(tokens, report) {
  const visible = tokens.filter(t => !/comment|newline/i.test(t.kind));
  for (const [i,t] of visible.entries()) {
    if (t.kind !== "identifier" && t.kind !== "keyword") continue;
    const name = t.value.toLowerCase().replaceAll("_", "");
    switch (name) {
      case "elseif": case "elif":
        report("CHAIN", t, "Use an exhaustive match for alternatives.");
        continue;
      case "else":
        if (["if", "unless"].includes(visible[i+1]?.value)) {
          report("CHAIN", t, "Chained alternatives are forbidden.");
          continue;
        }
        continue;
      case "try": case "catch": case "throw":
        report("EXCEPTION", t, "Return a typed failure explicitly.");
        continue;
      case "null": case "nan": case "undefined": case "nil": case "infinity":
        report("SENTINEL", t, "Represent uncertainty with ambig.");
        continue;
      default:
        if (/(?:cached?|fallback|default)(?:authori[sz]ation|permit|grant|allow|admit|success|verdict)|(?:authori[sz]ation|permit|grant|allow|admit|verdict)cache/.test(name)) {
          report("AUTH", t, "Cached or default decisions cannot grant authority.");
          continue;
        }
        continue;
    }
  }
}

// Iterative traversal bounds the cost of malformed trees. Compute local facts
// bottom-up once. A return after an if supplies its omitted false alternative,
// but cannot repair an empty true branch or an incomplete match arm.
// EnforcementExit is a local Int alias with a strict result contract.
// Read actual bindings and constants, never infer authority from a name.
// The Galerina policy decides which guard and terminal facts are sufficient.
const enforcementType = "EnforcementExit";
function enforcementDeclaration(ast) {
  const declarations = exitChildren(ast).filter(n => n.kind === "typeDecl" && n.value === enforcementType);
  const [target] = exitChildren(declarations[0]);
  return declarations.length === 1 && exitChildren(declarations[0]).length === 1 &&
    target?.kind === "typeRef" && target.value === "Int" && !exitChildren(target).length;
}

function enforcementProof(flow, declared, rules, expected) {
  if (!declared || flow.kind !== "pureFlowDecl") return 0;
  const name = n => n.value.split(":")[0].trim();
  const intParam = p => exitChildren(p).length === 1 && exitChildren(p)[0].value === "Int";
  const params = exitChildren(flow).filter(n => n.kind === "paramDecl");
  const inputs = new Set(params.map(name));
  if (inputs.size !== params.length || !params.every(intParam)) return 0;
  const statements = exitChildren(exitChildren(flow).at(-1));
  const last = statements.at(-1);
  const [subject, positive, other] = exitChildren(last);
  if (last?.kind !== "matchExpr" || exitChildren(last).length !== 3 ||
      subject?.kind !== "identifier" || !inputs.has(subject.value) ||
      positive?.kind !== "matchArm" || other?.kind !== "matchArm" || other.value !== "_") return 0;
  const returned = block => {
    const [stmt] = exitChildren(block);
    if (exitChildren(block).length !== 1 || stmt?.kind !== "returnStmt" || exitChildren(stmt).length !== 1) return "";
    return exitInteger(exitChildren(stmt)[0]);
  };
  const bindings = new Map(), checked = new Set(), declaredNames = new Set(inputs);
  const checks = [];
  let guards = 0;
  for (const stmt of statements.slice(0,-1)) {
    const [expr, branch] = exitChildren(stmt);
    if (stmt.kind === "letDecl") {
      const key = name(stmt);
      const args = exitChildren(expr);
      if (declaredNames.has(key) || exitChildren(stmt).length !== 1 ||
          expr?.kind !== "callExpr" || !args.length ||
          !args.every(arg => arg.kind === "identifier" && inputs.has(arg.value))) return 0;
      declaredNames.add(key);
      bindings.set(key,[expr.value,...args.map(arg => arg.value)]);
      continue;
    }
    if (stmt.kind !== "ifStmt" || exitChildren(stmt).length !== 2 ||
        expr?.kind !== "binaryExpr" || exitChildren(expr).length !== 2) return 0;
    const [left,right] = exitChildren(expr);
    if (left.kind !== "identifier") return 0;
    const expected = exitInteger(right), refusal = returned(branch);
    if (expected === "" || refusal === "") return 0;
    const guard = rules.exitGuardFact(Number(expr.value === "!="),expected,refusal);
    if (guard !== 1) return guard;
    const call = bindings.get(left.value);
    checks.push(call ?? [left.value]);
    const used = call ? call.slice(1) : [left.value];
    for (const key of used) {
      if (!inputs.has(key) || checked.has(key)) return 0;
      checked.add(key);
    }
    bindings.delete(left.value);
    guards += 1;
  }
  const accepted = returned(positive), fallback = returned(other);
  if (bindings.size || accepted === "" || fallback === "") return 0;
  if (expected) {
    const same = (x,y) => JSON.stringify(x) === JSON.stringify(y);
    const typed = exitChildren(flow).find(c => c.kind === "typeRef")?.value === enforcementType;
    const binding = rules.exitBindingFact(1,typed,same([...inputs],expected.parameters),
      same(checks,expected.guards),subject.value === expected.authority);
    if (binding !== 1) return binding;
  }
  return rules.exitAuthorityFact(guards,inputs.size,checked.size,!checked.has(subject.value),
    Number(positive.value === "1"),accepted,fallback);
}

function enforcementCarrier(row,actual,rules,count) {
  const params = row.type?.params;
  if (!Array.isArray(params) || params.length !== count || !Array.isArray(row.namedParams) ||
      row.namedParams.length !== count || /\b(?:i64|f32|f64)\./.test(row.body)) return 0;
  for (let i = 0; i < count; i += 1) {
    const p = row.namedParams[i];
    if (params[i] !== "i32" || p?.name !== "$p" + i || p.type !== "i32") return 0;
  }
  const literal = p => p?.expr?.length === 2 && p.expr[0] === "i32.const" &&
    (p.literal === "-1" || p.literal === "1") ? Number(p.literal) : 0;
  const results = row.type?.results;
  if (!actual.complete || actual.paths.slice(0,-2).some(p => literal(p) !== -1)) return -1;
  return rules.exitCarrierFact(row.returnType === enforcementType,
    Array.isArray(results) && results.length === 1 && results[0] === "i32",
    actual.paths.length,literal(actual.paths.at(-2)),literal(actual.paths.at(-1)));
}

// The required interface comes from a separate reviewed input. A module
// cannot erase its obligation by dropping both its local type and result.
function inspectBoundExits(ast, rules, issues, canonical) {
  const flows = exitFlows(ast);
  const declared = enforcementDeclaration(ast);
  const required = new Set([...rules.requiredExports(ast.location?.file),...rules.requiredExports(canonical)]);
  for (const row of required) {
    const matches = flows.filter(f => f.value === row.flow);
    const evidence = matches.length === 1 ? enforcementProof(matches[0],declared,rules,row) :
      rules.exitBindingFact(matches.length,false,false,false,false);
    if (rules.exitEnforce(evidence) !== 1) {
      issues.push(exitIssue("ENFORCEMENT",matches[0] ?? ast,"Missing or changed required decision " + row.flow,evidence));
    }
    continue;
  }
  const decisions = new Map();
  for (const f of flows) {
    if (exitChildren(f).find(t => t.kind === "typeRef")?.value !== enforcementType) continue;
    decisions.set(f.value,exitChildren(f).filter(n => n.kind === "paramDecl").length);
    continue;
  }
  if (decisions.size === 0) return;
  // The proof for a typed caller already requires each local call to be
  // guarded, with unique inputs, plus its own separate authority match.
  const todo = flows.map(f => [f,exitChildren(f).find(t => t.kind === "typeRef")?.value === enforcementType]);
  for (let i = 0; i < todo.length; i += 1) {
    const [node,typed] = todo[i];
    const children = exitChildren(node);
    if (todo.length + children.length > 250000) {
      issues.push(exitIssue("DEPTH",node,"Decision use exceeds the checked limit.",0));
      return;
    }
    if (node.kind === "callExpr" && decisions.has(node.value)) {
      const use = rules.exitCallerFact(typed,children.length,decisions.get(node.value));
      if (rules.exitEnforce(use) !== 1) issues.push(exitIssue("ENFORCEMENT",node,
        "Require a checked decision caller with all inputs for " + node.value,use));
    }
    for (const child of children) {
      todo.push([child,typed]);
      continue;
    }
    continue;
  }
  return;
}

// Count a conservative number of local source-node visits. Saturation keeps
// repeated calls and nested loops representable even for very large graphs.
// The loop factor includes the final condition check and is conditional on
// the separately verified standalone lowering fuel bound.
function inspectSourceWork(flows, order, rules, report) {
  const saturated = 1n << 8192n;
  const clamp = value => value >= saturated ? saturated : value;
  const add = (a, b) => clamp(a + b);
  const multiply = (a, b) => clamp(a * b);
  const names = new Set(order);
  const summaries = new Map();
  for (const flow of flows) {
    let visits = 0n;
    const calls = new Map();
    const pending = [[flow, 1n]];
    for (let i = 0; i < pending.length; i += 1) {
      const [node, weight] = pending[i];
      visits = add(visits, weight);
      if (node.kind === "callExpr" && names.has(node.value)) {
        calls.set(node.value, add(calls.get(node.value) ?? 0n, weight));
      }
      const childWeight = node.kind === "whileStmt" ? multiply(weight, 100001n) : weight;
      for (const child of exitChildren(node)) pending.push([child, childWeight]);
    }
    summaries.set(flow.value, { visits, calls, flow });
  }
  const totals = new Map();
  for (const name of [...order].reverse()) {
    const { visits, calls, flow } = summaries.get(name);
    let total = visits;
    for (const [callee, count] of calls) total = add(total, multiply(count, totals.get(callee)));
    totals.set(name, total);
    const bits = total.toString(2).length;
    const proof = rules.exitWorkBudget(bits);
    if (rules.exitEnforce(proof) !== 1) report("WORK", flow, "Local source work bound exceeds the proof representation.", proof);
  }
}

export function inspectExits(ast, tokens, rules, canonical) {
  const issues = [];
  const report = (key, n, msg, evidence) => issues.push(exitIssue(key, n, msg, evidence));
  inspectExitTokens(tokens, report);
  inspectBoundExits(ast,rules,issues,canonical);
  const flows = exitFlows(ast);
  const records = new Set(exitChildren(ast).filter(n => n.kind === "recordDecl" &&
    exitChildren(n).map(f => f.value).join(",") === "present: Bool,value: Int").map(n => n.value));
  const resultTypes = new Map(flows.map(f => [f,exitChildren(f).find(t => t.kind === "typeRef")?.value]));
  const signedReaders = new Map();
  const declared = enforcementDeclaration(ast);
  const hasEnforcement = [...resultTypes.values()].includes(enforcementType);
  for (const decl of exitChildren(ast)) {
    if (decl.kind === "typeDecl" && decl.value === enforcementType && (!declared || !hasEnforcement)) {
      report("ENFORCEMENT",decl,"EnforcementExit requires a direct Int declaration and an explicit result.",0);
    }
    if (decl.kind === "typeDecl" && exitChildren(decl)[0]?.value === enforcementType) {
      report("ENFORCEMENT", decl, "Declare EnforcementExit directly. A second alias loses the terminal contract.");
    }
  }
  for (const [flow,type] of resultTypes) {
    if (type === enforcementType) {
      const evidence = enforcementProof(flow, declared, rules);
      if (rules.exitEnforce(evidence) !== 1) report("ENFORCEMENT",flow,
        "Require guarded evidence, independent authority and a terminal refusal of -1.",evidence);
      continue;
    }
    if (signedExitWidth(type)) signedReaders.set(flow,signedExitReader(flow,type,rules));
    continue;
  }
  const edges = new Map(flows.map(f => [f.value, new Set()]));
  const parents = new Map();
  const nodes = flows.map(flow => ({ n: flow, flow, depth: 0, refusal: false, denied: false, ambiguous: false, selected: false }));
  for (let i = 0; i < nodes.length; i += 1) {
    const { n, flow, depth, refusal, denied, ambiguous, selected } = nodes[i];
    const c = exitChildren(n);
    if (depth > 256 || nodes.length + c.length > 250000) {
      report("DEPTH", n, "Control tree exceeds the checked limits.", 0);
      return issues;
    }
    if (n.kind === "callExpr" && edges.has(n.value)) edges.get(flow.value).add(n.value);
    const hold = refusal || (n.kind === "matchArm" && n.value === "_") || (n.kind === "checkArm" && n.value !== "if");
    for (const [index, child] of c.entries()) {
      parents.set(child, { n, index });
      nodes.push({ n: child, flow, depth: depth + 1, refusal: hold,
        denied: denied || (n.kind === "checkArm" && n.value === "deny"),
        ambiguous: ambiguous || (n.kind === "checkArm" && n.value === "ambig"),
        selected: selected || (n.kind === "checkArm" && n.value === "if") ||
          (n.kind === "matchArm" && n.value !== "_") || (n.kind === "ifStmt" && index === 1) });
    }
  }
  // Remove the acyclic part in linear time. A remaining cycle has no depth proof.
  const degree = new Map([...edges.keys()].map(k => [k, 0]));
  for (const calls of edges.values()) {
    for (const callee of calls) degree.set(callee, degree.get(callee) + 1);
  }
  const ready = [...degree.keys()].filter(k => degree.get(k) === 0);
  const frames = new Map([...degree.keys()].map(k => [k, 1]));
  for (let i = 0; i < ready.length; i += 1) {
    for (const name of edges.get(ready[i])) {
      frames.set(name, Math.max(frames.get(name), frames.get(ready[i]) + 1));
      degree.set(name, degree.get(name) - 1);
      if (degree.get(name) === 0) { ready.push(name); continue; }
      continue;
    }
  }
  if (ready.length !== edges.size) report("RECURSION", flows.find(f => degree.get(f.value)), "Call cycle lacks a depth proof.", 0);
  if (ready.length === edges.size) inspectSourceWork(flows, ready, rules, report);
  for (const flow of flows) {
    if (degree.get(flow.value) !== 0) continue;
    const depth = rules.exitCallDepth(frames.get(flow.value));
    if (rules.exitEnforce(depth) !== 1) report("CALL-DEPTH", flow, "Local call chain exceeds the strict frame limit.", depth);
  }

  const returns = new Set();
  const done = n => returns.has(n);
  const ok = evidence => rules.exitEnforce(evidence) === 1;
  for (const { n, flow, refusal, denied, ambiguous, selected } of nodes.reverse()) {
    const c = exitChildren(n);
    const tail = c.at(-1);
    const arms = c.slice(1);
    const count = key => arms.filter(a => a.kind === "checkArm" && a.value === key).length;
    let terminal = 0;
    switch (n.kind) {
      case "returnStmt": {
        terminal = rules.exitTerminal(1, c.length, true, false);
        if (!ok(terminal)) report("VALUE", n, "Return one explicit value.");
        const type = resultTypes.get(flow);
        if (signedReaders.has(flow)) {
          const proof = signedReaders.get(flow)(c[0]);
          if (!ok(proof)) report("WIDTH", n, "Signed return requires a proved " + type + " result.", proof);
        }
        const wire = exitVerdictLiteral(c[0], type);
        if (type === "Verdict" && (wire || refusal)) {
          const evidence = rules.exitVerdictFact(Number(wire || "0"), denied, ambiguous, refusal, selected);
          if (!ok(evidence)) report("AUTH", n, "Preserve typed refusal evidence and exclude default success.", evidence);
          break;
        }
        const fact = rules.exitRefusal(refusal, exitRefusalFact(c[0], type, records));
        if (!ok(fact)) report("AUTH", n, "A refusal or wildcard must establish a non-grant.", fact);
        break;
      }
      case "block": case "matchArm": case "checkArm":
        terminal = rules.exitTerminal(2, c.length, done(tail), false);
        if (c.slice(0,-1).some(done)) report("DEAD", n, "Unreachable code follows a terminal decision.");
        break;
      case "ifStmt": {
        const parent = parents.get(n);
        const sequence = exitChildren(parent?.n);
        const suffix = parent?.n.kind === "block" && parent.index < sequence.length - 1 && done(sequence.at(-1));
        const guard = c[0] && c[0].value !== "#record";
        if (!guard || !done(c[1])) report("TRUE", n, "True path requires an explicit exit.");
        if (!ok(rules.exitFalse(c.length, done(c[2]), suffix))) report("FALSE", n, "False path requires an explicit exit.");
        if (c[2]?.kind === "ifStmt" || exitChildren(c[2])[0]?.kind === "ifStmt") report("CHAIN", n, "Nested alternative disguises a chained test.");
        if (c[0]?.kind === "boolLiteral" && c[0].value === "true") report("AUTH", n, "An unconditional guard cannot establish authority.");
        terminal = rules.exitTerminal(3, c.length, arms.every(done), false);
        break;
      }
      case "matchExpr": {
        const wild = tail?.value === "_" && !arms.slice(0,-1).some(a => a.value === "_");
        if (!ok(rules.exitMatch(c.length, wild))) report("WILDCARD", n, "End with exactly one returning wildcard.");
        for (const a of arms) {
          if (a.kind === "matchArm" && done(a)) continue;
          report("ARM", a, "Each match arm must exit.");
        }
        terminal = rules.exitTerminal(4, c.length, arms.every(done), wild);
        break;
      }
      case "checkExpr": {
        const complete = ok(rules.exitCheck(c.length, count("deny"), count("ambig"), count("if")));
        if (!complete) report("K3", n, "Require exactly one deny, ambig and if arm.");
        for (const a of arms) {
          if (a.kind === "checkArm" && done(a)) continue;
          report("K3ARM", a, "Each Verdict arm must exit.");
        }
        terminal = rules.exitTerminal(5, c.length, complete && arms.every(done), false);
        break;
      }
      case "whileStmt":
        if (c.length !== 2 || c[0]?.value === "#record" || !exitChildren(c[1]).length) report("LOOP", n, "Require a loop condition and nonempty body.");
        break;
      default:
        if (edges.has(n.value) && /^(?:flowDecl|\w+FlowDecl)$/.test(n.kind) && !done(c.find(a => a.kind === "block"))) report("FLOW", n, "Flow requires an explicit terminal result.");
        if (/Stmt$/.test(n.kind) && n.kind !== "assignStmt") report("FORM", n, "Statement has no verified exit rule.", 0);
        break;
    }
    if (ok(terminal)) { returns.add(n); continue; }
    continue;
  }
  return issues;
}

// Structural paths keep nested alternatives distinct. Comparing just the number
// of returns misses a refusal changed to success or moved to a different arm.
function sourceExitPaths(flow) {
  const params = exitChildren(flow).filter(n => n.kind === "paramDecl");
  const types = new Map();
  const paths = [];
  const selectors = [], assignments = [];
  let loops = 0;
  function constant(n) {
    const c = exitChildren(n);
    if (n?.kind === "boolLiteral") return n.value === "true" ? "1" : "0";
    if (n?.kind === "numberLiteral" && /^\d+$/.test(n.value)) return n.value;
    if (n?.kind === "unaryExpr" && n.value === "-" && c[0]?.kind === "numberLiteral") return "-" + c[0].value;
    if (n?.kind === "binaryExpr" && exitRefusalFact(n) === 1) return "-1";
    return "";
  }
  function visit(n, route) {
    const c = exitChildren(n);
    switch (n.kind) {
      case "paramDecl": case "letDecl": case "mutDecl": case "assignStmt": {
        const [name, type] = n.value.split(":");
        if (n.kind !== "assignStmt") types.set(name.trim(), type?.trim());
        if (n.kind !== "paramDecl") {
          assignments.push({ name: "$" + name.trim(), route, step: selectors.length + paths.length, value: c[0] });
        }
        for (const child of c) visit(child, route);
        return;
      }
      case "returnStmt":
        paths.push({ route, literal: constant(c[0]), value: c[0] });
        return;
      case "ifStmt":
        selectors.push({ route, kind: "if", subject: c[0] });
        visit(c[1], route + "T");
        if (c[2]) { visit(c[2], route + "F"); return; }
        return;
      case "whileStmt":
        selectors.push({ route, kind: "while", subject: c[0] });
        loops += 1;
        visit(c[1], route + "W");
        return;
      case "checkExpr": {
        const trits = [["deny","-1"],["ambig","-128"],["if","1"]];
        for (const [index,[key,literal]] of trits.entries()) {
          const branch = route + "F".repeat(index);
          selectors.push({ route: branch, literal, kind: "check", subject: c[0] });
          visit(c.slice(1).find(a => a.value === key), branch + "T");
        }
        return;
      }
      case "matchExpr": {
        const arms = c.slice(1);
        const some = arms.find(a => a.value === "Some");
        const none = arms.find(a => a.value === "None");
        if (some && none && arms.length === 3) {
          // The Option emitter dispatches None first and folds the typed wildcard.
          // Only collapse identical scalar refusals. Other shapes require review.
          function returned(a) {
            if (!a) return "";
            if (a.kind === "returnStmt") return constant(exitChildren(a)[0]);
            return returned(exitChildren(a).at(-1));
          }
          if (returned(none) !== "" && returned(none) === returned(arms.at(-1))) {
            selectors.push({ route, kind: "option", subject: c[0] });
            visit(none, route + "T");
            visit(some, route + "F");
            return;
          }
        }
        for (const [index,arm] of arms.entries()) {
          const branch = route + "F".repeat(index);
          if (arm.value !== "_") {
            const literal = arm.value === "true" ? "1" : arm.value === "false" ? "0" : arm.value;
            selectors.push({ route: branch, literal, kind: "match", subject: c[0] });
          }
          visit(arm, arm.value === "_" ? branch : branch + "T");
        }
        return;
      }
      default:
        for (const child of c) visit(child, route);
        return;
    }
  }
  visit(flow, "");
  const resultType = exitChildren(flow).find(n => n.kind === "typeRef")?.value;
  return { paths, selectors, loops, params, types, assignments, resultType };
}

// Parse only the compiler's folded instruction form. Bound nesting and refuse
// broken grouping. Multiline result blocks are single values, not lost exits.
function foldedInstructions(body) {
  const frames = [[]];
  for (const token of body.replace(/;;[^\n]*/g,"").match(/\(|\)|[^\s()]+/g) ?? []) {
    if (token === "(") {
      if (frames.length > 512) return [];
      const next = [];
      frames.at(-1).push(next);
      frames.push(next);
      continue;
    }
    if (token === ")") {
      if (frames.length < 2 || !frames.at(-1).length) return [];
      frames.pop();
      continue;
    }
    frames.at(-1).push(token);
  }
  return frames.length === 1 ? frames[0] : [];
}

function loweredExitPaths(body, rules, typedVerdict) {
  const root = foldedInstructions(body);
  const paths = [], selectors = [], abi = [], assignments = [];
  const bindings = new Map(), writes = new Map(), observedBindings = new Set();
  let returns = 0;
  const pending = [...root];
  while (pending.length) {
    const e = pending.pop();
    if (!Array.isArray(e)) continue;
    if (e[0] === "return") returns += 1;
    if (e[0] === "local.set" || e[0] === "local.tee") writes.set(e[1], (writes.get(e[1]) ?? 0) + 1);
    for (const child of e) if (Array.isArray(child)) pending.push(child);
  }
  let bounded = true;
  let loops = 0;
  const literal = e => e?.length === 2 && /^(i32|i64)\.const$/.test(e?.[0]) ? e[1] : "";
  const value = e => /^(?:[if](32|64)\.|local\.get$|global\.get$|call$|select$)/.test(e?.[0]) ||
    (e?.[0] === "block" && e[1]?.[0] === "result" && value(e.at(-1)));
  function visit(seq, route, yieldTail, optionInput = "") {
    for (const [index,e] of seq.entries()) {
      const last = index === seq.length - 1;
      const result = last && yieldTail;
      if (e[0] === "local.set" && /^\$__fungi_(chk|match)_\d+$/.test(e[1])) {
        if (e.length !== 3 || writes.get(e[1]) !== 1) return false;
        // Some(_) still extracts the payload. Accept only that exact read,
        // first in the present arm of the same Option selector.
        if (index === 0 && optionInput && /^\$__fungi_match_\d+$/.test(e[1]) &&
            JSON.stringify(e[2]) === JSON.stringify(["call","$host___option_value_v2",["local.get",optionInput]])) {
          observedBindings.add(e[1]);
        }
        bindings.set(e[1], e[2]);
        continue;
      }
      if (e[0] === "local.set") {
        if (e.length !== 3 || result) return false;
        assignments.push({ name: e[1], route, step: selectors.length + paths.length, expr: e[2] });
        continue;
      }
      if (e[0] === "return") {
        if (e.length !== 2 || !Array.isArray(e[1]) || !last) return false;
        returns -= 1;
        paths.push({ route, literal: literal(e[1]), expr: e[1] });
        return true;
      }
      if (e[0] === "if") {
        const gives = e[1]?.[0] === "result";
        const test = e[gives ? 2 : 1];
        const yes = e.find(a => a[0] === "then");
        const no = e.find(a => a[0] === "else");
        if (!yes || (gives && !no) || e.length !== 3 + Number(gives) + Number(Boolean(no)) ||
            e[gives ? 3 : 2] !== yes || (no && e.at(-1) !== no)) return false;
        if (!gives && !no && yes[1]?.[0] === "unreachable") {
          if (route || selectors.length || paths.length) return false;
          abi.push(e);
          continue;
        }
        if (gives && !result) return false;
        const input = test?.[0] === "call" ? test[2] : test?.[1];
        if (bindings.has(input?.[1])) observedBindings.add(input[1]);
        selectors.push({ route, test, loop: false, binding: bindings.get(input?.[1]), fallback: no });
        if (!visit(yes.slice(1), route + "T", gives)) return false;
        const option = test?.length === 3 && test[0] === "call" && test[1] === "$host___option_is_none_v2" &&
          input?.length === 2 && input[0] === "local.get" && /^\$__fungi_match_\d+$/.test(input[1]) && bindings.has(input[1]);
        if (no && !visit(no.slice(1), route + "F", gives, option ? input[1] : "")) return false;
        continue;
      }
      if (e[0] === "block" && typeof e[1] === "string" && e[2]?.[0] === "loop") {
        loops += 1;
        const loop = e[2];
        const [test, inc, guard] = loop.slice(2,5);
        const fuel = inc?.[1];
        const check = guard?.[1];
        const back = loop.at(-1);
        const increments = inc?.[0] === "local.set" && /^\$__while_fuel_\d+$/.test(fuel)
          && writes.get(fuel) === 1 && inc.length === 3 && inc[2]?.length === 3 && inc[2]?.[0] === "i32.add" && inc[2][1]?.[0] === "local.get" && inc[2][1][1] === fuel && literal(inc[2][2]) === "1";
        const trap = guard?.length === 3 && guard[0] === "if" && guard[2]?.length === 2 && check?.length === 3 && check[0] === "i32.gt_u" && check[1]?.[0] === "local.get"
          && check[1][1] === fuel && literal(check[2]) === "100000" && guard[2]?.[0] === "then" && guard[2][1] === "unreachable";
        const exits = e.length === 3 && test?.length === 3 && test[0] === "br_if" && test[1] === e[1] &&
          back?.length === 2 && back[0] === "br" && back[1] === loop[1];
        selectors.push({ route, loop: true, test: test?.[2] });
        const work = loop.slice(5,-1);
        // Wasm locals start at zero. Require a declared local, not a parameter,
        // and exactly one write before passing the observed counter to Fungi.
        const local = root.filter(row => Array.isArray(row) && row.length === 3 &&
          row[0] === "local" && row[1] === fuel && row[2] === "i32").length === 1;
        const progress = local && increments && trap
          ? rules.exitFuelProgress(0, Number(literal(inc[2][2])), Number(literal(check[2])))
          : 0;
        if (rules.exitLoop(exits, work.length > 0, progress === 1) !== 1) bounded = false;
        if (!visit(work, route + "W", false)) return false;
        continue;
      }
      if (e[0] === "loop" || e[0] === "br" || e[0] === "br_if") return false;
      if (result && value(e)) { paths.push({ route, literal: literal(e), expr: e }); continue; }
      if (result && e[0] !== "unreachable") return false;
      if (typedVerdict) {
        if (last && e.length === 1 && e[0] === "unreachable") continue;
        if (!route && e.length === 3 && e[0] === "local" && /^\$[\w]+$/.test(e[1]) && e[2] === "i32") continue;
        return false;
      }
      continue;
    }
    return !yieldTail || seq.length > 0;
  }
  // Every folded return must be a visited exit. A compiler temporary can
  // never be an unobserved route around the source control tree.
  const complete = ![...writes.keys()].some(name => /^\$p\d+$/.test(name)) && visit(root, "", true) &&
    returns === 0 && bindings.size === observedBindings.size;
  return { paths, selectors, complete, bounded, loops, abi, assignments, writes };
}

// The emitter resets the intern table for every module. Validate the snapshot
// from that same synchronous build. Reading a handle never interns new text.
function exitLiteralTable(rows) {
  const unknown = { evidence: 0 };
  if (isProxy(rows) || !Array.isArray(rows) || rows.length < 1 || rows.length > 250001) return unknown;
  const values = [], seen = new Set();
  let length = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = Object.getOwnPropertyDescriptor(rows, i)?.value;
    if (!row || typeof row !== "object" || isProxy(row) || Object.getPrototypeOf(row) !== Object.prototype) return unknown;
    const handle = Object.getOwnPropertyDescriptor(row, "handle")?.value;
    const value = Object.getOwnPropertyDescriptor(row, "value")?.value;
    if (!Object.is(handle,i) || typeof value !== "string" || seen.has(value)) return unknown;
    if ((i === 0) !== (value === "")) return unknown;
    length += value.length;
    if (length > MAX_SOURCE_BYTES) return unknown;
    values.push(value);
    seen.add(value);
  }
  return { evidence: 1, values };
}

// Compare the guard which chooses each exit, including the tested input.
// This is a bounded check of folded instructions, not general WAT equivalence.
function exitSelectorsAgree(expected, actual, stringOperand, layouts) {
  const params = expected.params;
  const names = params.map(p => p.value.split(":")[0].trim());
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const get = name => ["local.get",name];
  const bit = value => ["i32.const",value];
  const abi = [];
  for (const [index,param] of params.entries()) {
    if (exitChildren(param)[0]?.value !== "Verdict") continue;
    const eq = v => ["i32.eq",get("$p" + index),bit(v)];
    const valid = ["i32.or",eq("-1"),["i32.or",eq("-128"),eq("1")]];
    abi.push(["if",["i32.eqz",valid],["then",["unreachable"]]]);
  }
  if (!same(abi,actual.abi) || expected.selectors.length !== actual.selectors.length) return false;
  const comparison = new Map([["==","eq"],["!=","ne"],["<","lt"],[">","gt"],["<=","le"],[">=","ge"]]);
  const inverse = new Map([["eq","ne"],["ne","eq"],["lt","ge"],["gt","le"],["le","gt"],["ge","lt"]]);
  function stringValue(node) {
    if (node.kind === "stringLiteral") return true;
    if (node.kind === "identifier") return expected.types.get(node.value) === "String";
    if (node.kind !== "memberExpr") return false;
    const receiver = exitChildren(node)[0];
    const layout = layouts.get(expected.types.get(receiver?.value));
    return layout?.fields.find(field => field.name === node.value)?.type === "String";
  }
  const checked = new Map([["+","add"],["-","sub"],["*","mul"]]);
  const calls = new Map([
    ["append","$host___array_append"],["count","$host___array_length"],["Some","$host___option_some_v2"],
    ["startsWith","$host___str_starts_with"],["Err","$host___result_err"],["Ok","$host___result_ok"]
  ]);
  // The same i64 storage carries two different arithmetic contracts. Resolve
  // the contract from source types before checking the emitted instruction.
  const wide = t => t === "Int64" || t === "UInt64";
  const sourceType = n => n.kind === "identifier" ? expected.types.get(n.value) : (n.kind === "callExpr" && n.value === "readI64" && exitChildren(n)[0]?.kind === "identifier" && exitChildren(n)[0]?.value === "Slice" ? "Int64" : "");
  function wideOperand(n,e,type) {
    if (n.kind === "identifier") {
      const t = sourceType(n);
      if (t === type) return e?.[0] === "local.get" && operand(n,e);
      return type === "Int64" && (t === "Int" || t === "Int32") &&
        e?.length === 2 && e[0] === "i64.extend_i32_s" && e[1]?.[0] === "local.get" && operand(n,e[1]);
    }
    if (n.kind === "numberLiteral" || n.kind === "unaryExpr") {
      return e?.[0] === "i64.const" && operand(n,e);
    }
    if (n.kind === "callExpr" && sourceType(n) === type) return operand(n,e,false,type);
    return n.kind === "binaryExpr" && operand(n,e,false,type);
  }
  function wideBinary(n,e,type,negate) {
    const c = exitChildren(n);
    if (c.length !== 2 || !wide(type)) return false;
    const signed = type === "Int64";
    const op = comparison.get(n.value);
    if (op) {
      const want = negate ? inverse.get(op) : op;
      const suffix = want === "eq" || want === "ne" ? "" : (signed ? "_s" : "_u");
      return e.length === 3 && e[0] === "i64." + want + suffix &&
        wideOperand(c[0],e[1],type) && wideOperand(c[1],e[2],type);
    }
    if (negate) return false;
    if (checked.has(n.value)) {
      const helper = "$fungi_checked_" + checked.get(n.value) + (signed ? "_i64" : "_u64");
      return e.length === 4 && e[0] === "call" && e[1] === helper &&
        wideOperand(c[0],e[2],type) && wideOperand(c[1],e[3],type);
    }
    if (n.value !== "/" && n.value !== "%") return false;
    const name = (n.value === "/" ? "i64.div" : "i64.rem") + (signed ? "_s" : "_u");
    return e.length === 3 && e[0] === name &&
      wideOperand(c[0],e[1],type) && wideOperand(c[1],e[2],type);
  }
  function operand(n,e,negate = false,declared = "") {
    if (!n || !Array.isArray(e)) return false;
    if (n.kind === "binaryExpr") {
      const t = exitChildren(n).map(sourceType).find(wide);
      if (t || wide(declared)) {
        const type = t ?? declared;
        if (!comparison.has(n.value) && declared && declared !== type) return false;
        return wideBinary(n,e,type,negate);
      }
    }
    if (e[0] === "call" && e[1] === "$fungi_assert_finite_f64" && e.length === 3) {
      const inner = e[2];
      if (n.kind !== "binaryExpr" || !checked.has(n.value)) return operand(n,inner,negate);
      const args = exitChildren(n);
      return !negate && inner?.length === 3 && inner[0] === "f64." + checked.get(n.value) &&
        operand(args[0],inner[1]) && operand(args[1],inner[2]);
    }
    if (e[0] === "i64.extend_i32_s" && e.length === 2) return operand(n,e[1],negate);
    if (negate && e[0] === "i32.eqz" && e.length === 2) return operand(n,e[1]);
    const c = exitChildren(n);
    if (negate && (n.kind !== "binaryExpr" || !comparison.has(n.value))) return false;
    switch (n.kind) {
      case "identifier": {
        if (n.value === "None") return same(e,["call","$host___option_none_v2"]);
        const index = names.indexOf(n.value);
        return same(e,get(index < 0 ? "$" + n.value : "$p" + index));
      }
      case "boolLiteral":
        return same(e,bit(n.value === "true" ? "1" : "0"));
      case "stringLiteral":
        return stringOperand(n.value,e);
      case "numberLiteral":
        return e.length === 2 && (/^i(32|64)\.const$/.test(e[0]) ? e[1] === n.value :
          e[0] === "f64.const" && /^\d+(\.\d+)?$/.test(e[1]) && Number(e[1]) === Number(n.value));
      case "unaryExpr":
        if (n.value === "!") return e.length === 2 && e[0] === "i32.eqz" && operand(c[0],e[1]);
        if (n.value !== "-" || e.length !== 2) return false;
        if (e[0] === "f64.neg") return operand(c[0],e[1]);
        return /^i(32|64)\.const$/.test(e[0]) && c[0]?.kind === "numberLiteral" && e[1] === "-" + c[0].value;
      case "memberExpr": {
        if (c.length !== 1 || c[0].kind !== "identifier") return false;
        const layout = layouts.get(expected.types.get(c[0].value));
        const slot = layout?.fields.find(field => field.name === n.value);
        if (!slot) return false;
        return e.length === 2 && e[0] === slot.watType + ".load" && e[1]?.[0] === "i32.add" && e[1].length === 3 &&
          operand(c[0],e[1][1]) && same(e[1][2],bit(String(slot.offset)));
      }
      case "callExpr": {
        if (n.value === "#record") {
          // Constructors can list fields in any order. Use their declared slots.
          const layout = layouts.get(n.typeName ?? declared);
          if (!layout || layout.fields.length !== c.length) return false;
          const base = e[2]?.[1];
          const heap = ["global.get","$__fungi_heap"];
          if (e.length !== c.length + 5 || e[0] !== "block" || !same(e[1],["result","i32"]) ||
              !/^\$__fungi_rec_\d+$/.test(base) || !same(e.at(-1),get(base))) return false;
          if (!same(e[2],["local.set",base,heap]) ||
              !same(e[3],["global.set","$__fungi_heap",["i32.add",heap,bit(String(layout.size))]])) return false;
          const fields = new Map(layout.fields.map(slot => [slot.name,slot]));
          return c.every((field,i) => {
            const slot = fields.get(field.value);
            if (!slot || !fields.delete(field.value)) return false;
            const store = e[i+4];
            return store?.length === 3 && store[0] === slot.watType + ".store" &&
              same(store[1],["i32.add",get(base),bit(String(slot.offset))]) && operand(exitChildren(field)[0],store[2]);
          });
        }
        if (n.value === "toLower" && c.length === 1)
          return e.length === 3 && e[0] === "call" && e[1] === "$host___str_to_lower" && operand(c[0],e[2]);
        if (n.value === "toString" && c.length === 1 && c[0].kind === "callExpr" && c[0].value === "fromCode") {
          const args = exitChildren(c[0]);
          return args.length === 2 && args[0].kind === "identifier" && args[0].value === "Char" &&
            e.length === 3 && e[0] === "call" && e[1] === "$host___int_to_str" && e[2]?.length === 3 &&
            e[2][0] === "call" && e[2][1] === "$host___char_from_code" && operand(args[1],e[2][2]);
        }
        if (n.value === "empty" && c.length === 1 && c[0].kind === "identifier" && c[0].value === "Array")
          return same(e,["call","$host___array_create"]);
        if (c[0]?.kind === "identifier" && c[0].value === "Slice") {
          if (n.value === "readU8" && c.length === 4)
            return e.length === 5 && e[0] === "call" && e[1] === "$fungi_slice_read_u8" && operand(c[1],e[2]) && operand(c[2],e[3]) && operand(c[3],e[4]);
          if (n.value === "readI32" && c.length === 4)
            return e.length === 5 && e[0] === "call" && e[1] === "$fungi_slice_read_i32" && operand(c[1],e[2]) && operand(c[2],e[3]) && operand(c[3],e[4]);
          if (n.value === "readI64" && c.length === 4)
            return e.length === 5 && e[0] === "call" && e[1] === "$fungi_slice_read_i64" && operand(c[1],e[2]) && operand(c[2],e[3]) && operand(c[3],e[4]);
          if (n.value === "inBoundsK3" && c.length === 5)
            return e.length === 6 && e[0] === "call" && e[1] === "$fungi_slice_in_bounds_k3" && operand(c[1],e[2]) && operand(c[2],e[3]) && operand(c[3],e[4]) && operand(c[4],e[5]);
          if (n.value === "eqBytesK3" && c.length === 5)
            return e.length === 6 && e[0] === "call" && e[1] === "$fungi_slice_eq_bytes_k3" && operand(c[1],e[2]) && operand(c[2],e[3]) && operand(c[3],e[4]) && operand(c[4],e[5]);
        }
        const target = calls.get(n.value) ?? "$" + n.value;
        return e[0] === "call" && e[1] === target && e.length === c.length + 2 && c.every((arg,i) => operand(arg,e[i+2]));
      }
      case "binaryExpr": {
        const op = comparison.get(n.value);
        if (op) {
          const want = negate ? inverse.get(op) : op;
          // String equality compares content. Integer equality only compares handles.
          if (c.some(stringValue)) {
            if (want !== "eq" && want !== "ne") return false;
            if (want === "ne" && (e.length !== 2 || e[0] !== "i32.eqz")) return false;
            const text = want === "ne" ? e[1] : e;
            return text?.length === 4 && text[0] === "call" && text[1] === "$host___str_eq" &&
              operand(c[0],text[2]) && operand(c[1],text[3]);
          }
          const intOp = want === "eq" || want === "ne" ? want : want + "_s";
          return e.length === 3 && ["i32."+intOp,"f64."+want].includes(e[0]) &&
            operand(c[0],e[1]) && operand(c[1],e[2]);
        }
        if (n.value === "&&" || n.value === "||") {
          if (e.length !== 5 || e[0] !== "if" || !same(e[1],["result","i32"]) || !operand(c[0],e[2])) return false;
          if (e[3]?.[0] !== "then" || e[4]?.[0] !== "else" || e[3].length !== 2 || e[4].length !== 2) return false;
          if (n.value === "&&") return operand(c[1],e[3][1]) && same(e[4][1],bit("0"));
          return same(e[3][1],bit("1")) && operand(c[1],e[4][1]);
        }
        if (n.value === "-" && e[0] === "i32.const" && e.length === 2 && c.length === 2 &&
            c.every(a => a.kind === "numberLiteral" && /^\d{1,10}$/.test(a.value) && Number(a.value) <= 2147483647)) {
          return e[1] === String(Number(c[0].value) - Number(c[1].value));
        }
        if (n.value === "/" && e[0] === "i32.div_s") return e.length === 3 && operand(c[0],e[1]) && operand(c[1],e[2]);
        if (n.value === "+" && e[0] === "call" && e[1] === "$host___str_concat")
          return e.length === 4 && operand(c[0],e[2]) && operand(c[1],e[3]);
        if (checked.has(n.value)) return e[0] === "call" &&
          e[1] === "$fungi_checked_" + checked.get(n.value) + "_i32" &&
          e.length === 4 && operand(c[0],e[2]) && operand(c[1],e[3]);
        return n.value === "%" && e[0] === "i32.rem_s" && e.length === 3 && operand(c[0],e[1]) && operand(c[1],e[2]);
      }
      default:
        return false;
    }
  }
  const checkedInputs = new Map();
  function agrees(item,index) {
    const row = actual.selectors[index];
    if (!row || item.route !== row.route || (item.kind === "while") !== row.loop) return false;
    const e = row.test;
    if (!Array.isArray(e)) return false;
    const subject = item.subject;
    switch (item.kind) {
      case "if": case "while":
        return operand(subject,e,row.loop);
      case "option": {
        const name = e[2]?.[1];
        return /^\$__fungi_match_\d+$/.test(name) && same(e,["call","$host___option_is_none_v2",get(name)]) &&
          operand(subject,row.binding);
      }
      case "check": {
        const name = e[1]?.[1];
        if (!/^\$__fungi_chk_\d+$/.test(name) || !same(e,["i32.eq",get(name),bit(item.literal)])) return false;
        if (item.literal === "-1") checkedInputs.set(subject,name);
        if (checkedInputs.get(subject) !== name || !operand(subject,row.binding)) return false;
        return item.literal !== "1" || same(row.fallback,["else",["unreachable"]]);
      }
      case "match": {
        if (/^".*"$/.test(item.literal)) return e.length === 4 && e[0] === "call" && e[1] === "$host___str_eq" &&
          operand(subject,e[2]) && stringOperand(item.literal,e[3]);
        if (!/^-?\d+$/.test(item.literal)) return false;
        const width = expected.types.get(subject.value) === "Int64" ? "i64" : "i32";
        return e[0] === width + ".eq" && e.length === 3 && operand(subject,e[1]) && same(e[2],[width + ".const",item.literal]);
      }
      default:
        return false;
    }
  }
  // A returned local is only as reliable as its writes. Bind each source
  // assignment to the same branch and ordering relative to selectors and exits.
  const counts = new Map();
  for (const { name } of expected.assignments) counts.set(name,(counts.get(name) ?? 0) + 1);
  for (const [name,count] of counts) if (actual.writes.get(name) !== count) return false;
  const assigned = actual.assignments;
  if (assigned.length !== expected.assignments.length) return false;
  for (const [i,source] of expected.assignments.entries()) {
    const row = assigned[i];
    if (source.name !== row.name || source.route !== row.route || source.step !== row.step) return false;
    if (!operand(source.value,row.expr,false,expected.types.get(source.name.slice(1)))) return false;
  }
  if (!expected.selectors.every(agrees)) return false;
  return expected.paths.every((path,i) => {
    const target = actual.paths[i];
    if (!target || path.route !== target.route) return false;
    const verdict = exitVerdictLiteral(path.value, expected.resultType);
    if (verdict) return !expected.types.has("Verdict") && same(target.expr, bit(verdict));
    if (path.literal) return path.literal === target.literal && target.expr?.length === 2;
    return operand(path.value,target.expr,false,expected.resultType);
  });
}

export function inspectLowering(ast, bodies, rules, strings, layouts = new Map(), canonical) {
  const literals = exitLiteralTable(strings);
  const issues = [], withheld = [];
  inspectBoundExits(ast,rules,issues,canonical);
  const declared = enforcementDeclaration(ast);
  for (const flow of exitFlows(ast)) {
    const rows = bodies.filter(f => f.name === flow.value);
    const body = rows[0]?.body ?? "";
    if (rows.length !== 1 || !body.trim()) {
      issues.push(exitIssue("LOWER", flow, "Missing or duplicate lowered flow " + flow.value));
      continue;
    }
    const enforcing = exitChildren(flow).find(n => n.kind === "typeRef")?.value === enforcementType;
    if (enforcing && rules.exitEnforce(enforcementProof(flow,declared,rules)) !== 1) {
      issues.push(exitIssue("ENFORCEMENT",flow,"Unproved enforcement contract in " + flow.value));
      continue;
    }
    if (/unsupported-in-WASM|emitter cannot lower/.test(body)) {
      issues.push(exitIssue(enforcing ? "ENFORCEMENT" : "LOWER-UNKNOWN", flow,
        "Executable exit cannot be proved in " + flow.value, 0));
      withheld.push(flow.value);
      continue;
    }
    const expected = sourceExitPaths(flow);
    const signed = signedExitWidth(expected.resultType);
    if (signed) {
      const read = signedExitReader(flow,expected.resultType,rules);
      const results = rows[0].type?.results;
      const proofs = expected.paths.map(p => read(p.value));
      if (rows[0].returnType !== expected.resultType || !Array.isArray(results) || results.length !== 1 || results[0] !== "i32") {
        issues.push(exitIssue("WIDTH", flow, "Signed result declaration changed in " + flow.value));
        continue;
      }
      if (!proofs.length || proofs.some(v => rules.exitEnforce(v) !== 1)) {
        issues.push(exitIssue("WIDTH", flow, "Unproved signed exit in " + flow.value, proofs.includes(-1) ? -1 : 0));
        continue;
      }
    }
    // Only the exact annotations on typed literal returns are recognised.
    // The selector comparison also checks the emitted i32 against the AST.
    let instructions = body;
    if (expected.resultType === "Verdict") {
      const values = expected.paths.map(p => exitVerdictLiteral(p.value, expected.resultType)).filter(Boolean);
      const emitted = [];
      instructions = body.replace(/\(i32\.const (-1|-128|1)\) \(; Verdict\.(Deny|Unknown|Allow) ;\)/g, (text, value, name) => {
        const label = exitVerdictWire(name);
        if (label !== value) return text;
        emitted.push(value);
        return "(i32.const " + value + ")";
      });
      if (rows[0].returnType !== "Verdict" || rows[0].type?.results?.length !== 1 || rows[0].type.results[0] !== "i32" ||
          values.length !== emitted.length || values.some((v,i) => v !== emitted[i]) || /\(;|;\)/.test(instructions)) {
        issues.push(exitIssue("LOWER", flow, "Unverified Verdict result in " + flow.value, 0));
        continue;
      }
    }
    const actual = loweredExitPaths(instructions, rules, enforcing || expected.resultType === "Verdict" || signed !== 0);
    if (enforcing && rules.exitEnforce(enforcementCarrier(rows[0],actual,rules,expected.params.length)) !== 1) {
      issues.push(exitIssue("ENFORCEMENT",flow,"Lowered enforcement result differs in " + flow.value));
      continue;
    }
    if (signed) {
      const parameter = expected.paths.some(p => p.value?.kind === "identifier");
      const wrongLiteral = actual.paths.some(p => p.literal && p.expr[0] !== "i32.const");
      const wrongGuard = parameter && (/\b(?:i64|f32|f64)\./.test(instructions) ||
        !Array.isArray(rows[0].type?.params) || !Array.isArray(rows[0].namedParams) ||
        rows[0].namedParams.length !== expected.params.length ||
        rows[0].namedParams.some((p,i) => p?.name !== "$p" + i || p.type !== rows[0].type.params[i]) ||
        rows[0].type.params.length !== expected.params.length ||
        expected.params.some((p,i) => exitChildren(p)[0]?.value === expected.resultType && rows[0].type.params[i] !== "i32"));
      if (wrongLiteral || wrongGuard) {
        issues.push(exitIssue("WIDTH", flow, "Unverified signed result carrier in " + flow.value, 0));
        continue;
      }
    }
    // String handles may occur in guards, match patterns, calls and results.
    // Compare the emitter's dequoted text exactly, without coercion or decoding.
    let textEvidence = 1;
    function stringOperand(quoted, e) {
      if (literals.evidence !== 1) {
        textEvidence = 0;
        return false;
      }
      if (typeof quoted !== "string" || quoted.length < 2 || !quoted.startsWith('"') || !quoted.endsWith('"')) return false;
      if (!Array.isArray(e) || e.length !== 2 || e[0] !== "i32.const" || typeof e[1] !== "string") return false;
      if (!/^(0|[1-9]\d{0,5})$/.test(e[1])) return false;
      const index = Number(e[1]);
      return index < literals.values.length && literals.values[index] === quoted.slice(1,-1);
    }
    const targets = exitSelectorsAgree(expected, actual, stringOperand, layouts);
    const evidence = rules.exitLowered(expected.paths.length, actual.paths.length, actual.complete, targets);
    if (!actual.bounded || expected.loops !== actual.loops) issues.push(exitIssue("LOOP", flow, "Loop fuel or exit unverified in " + flow.value, 0));
    if (rules.exitEnforce(textEvidence) !== 1) {
      issues.push(exitIssue("LOWER", flow, "Unverified string table in " + flow.value, textEvidence));
      continue;
    }
    if (rules.exitEnforce(evidence) !== 1) issues.push(exitIssue("LOWER", flow, "Exit path or result mismatch in " + flow.value, evidence));
    continue;
  }
  return { issues, withheld };
}

function isDirectRun() {
  const argv1 = process.argv[1];
  if (typeof argv1 !== "string" || argv1.length === 0) return false;
  return resolve(fileURLToPath(import.meta.url)) === resolve(argv1);
}

if (isDirectRun()) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
