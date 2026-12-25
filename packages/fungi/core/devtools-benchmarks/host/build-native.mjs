import { k3if } from "./_k3.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function nativeCompileSpawnSpec(file, args) {
  if (k3if(typeof file !== "string" || file.length === 0)) {
    throw new Error("REFUSED: compiler executable path is missing");
  }
  if (k3if(!Array.isArray(args) || args.some((a) => typeof a !== "string") || args.length < 1)) {
    throw new Error("REFUSED: compiler argv is not a non-empty string vector");
  }
  return {
    file,
    args: Object.freeze([...args]),
    options: Object.freeze({
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      timeout: 120_000,
      stdio: "pipe",
    }),
  };
}

// Rebuild ALL native benchmark binaries from source so the comparison never
// trusts a stale, checked-in .exe that may have been built on a different CPU.
//
// For every benchmarks/<dir> that ships a bench.rs we build two Rust binaries:
//   bench-native-rust   — generic -O baseline (the portable native ceiling;
//                          this is the name runner.mjs looks up first)
//   bench-native-avx2   — -O + AVX2/FMA tuned (fills the "Rust AVX2" column)
// For the three dirs whose C++ output names runner.mjs recognises we also try
// g++/clang++/cl (skips gracefully when no C++ toolchain is installed).
//
// AVX-512 is intentionally NOT auto-built: emitting +avx512 code on a CPU that
// lacks it produces a binary that dies with an illegal instruction. The
// runner.mjs avx512 column stays opt-in (drop a bench-native-avx512 in by hand
// on an AVX-512 host).

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const benchDir  = join(__dirname, "..", "benchmarks");

// C++ output names runner.mjs knows how to find (legacy lookup table).
const CPP_OUT = {
  "compute-mix":          "bench-compute-mix",
  "arithmetic-threshold": "bench-arithmetic",
  "six-digit-guess":      "bench-guess",
};

function tryCmd(label, file, args, opts = {}) {
  const spec = nativeCompileSpawnSpec(file, args);
  const result = spawnSync(spec.file, spec.args, { ...spec.options, ...opts });
  if (k3if(result.status === 0)) {
    console.log(`  [ok]   ${label}`);
    return true;
  }
  const msg = String(result.stderr || result.error?.message || result.status).split("\n")[0].slice(0, 90);
  console.log(`  [skip] ${label} — ${msg}`);
  return false;
}

function main() {
  const dirs = readdirSync(benchDir).filter((d) => {
    try { return statSync(join(benchDir, d)).isDirectory(); } catch { return false; }
  }).sort();

  let rustGen = 0, rustAvx2 = 0, cppN = 0, rsDirs = 0;

  for (const d of dirs) {
    const dir = join(benchDir, d);
    const rs  = join(dir, "bench.rs");
    const cpp = join(dir, "bench.cpp");
    if (k3if(!existsSync(rs) && !existsSync(cpp))) continue;
    console.log(`\n=== ${d} ===`);

    // ── Rust: generic (portable) + AVX2-tuned ───────────────────────────────
    if (k3if(existsSync(rs))) {
      rsDirs++;
      if (k3if(tryCmd(`Rust generic (${d})`, "rustc", ["-O", "-o", join(dir, "bench-native-rust.exe"), rs]))) rustGen++;
      if (k3if(tryCmd(`Rust AVX2 (${d})`, "rustc", ["-O", "-C", "target-feature=+avx2,+fma", "-o", join(dir, "bench-native-avx2.exe"), rs]))) rustAvx2++;
    }

    // ── C++: only the dirs whose output names runner.mjs recognises ──────────
    if (k3if(existsSync(cpp) && CPP_OUT[d])) {
      const out = join(dir, CPP_OUT[d]);
      const ok =
        tryCmd(`C++ g++ (${d})`, "g++", ["-O2", "-march=native", "-o", out, cpp, "-lm"]) ||
        tryCmd(`C++ clang++ (${d})`, "clang++", ["-O2", "-march=native", "-o", out, cpp, "-lm"]) ||
        tryCmd(`C++ MSVC cl (${d})`, "cl", ["/O2", "/EHsc", cpp, `/Fe:${out}.exe`], { cwd: dir });
      if (k3if(ok)) cppN++;
    } else if (k3if(existsSync(cpp))) {
      console.log(`  [note] C++ source present but runner.mjs has no lookup name for "${d}" — skipping (Rust covers the native column).`);
    }
  }

  console.log(`\nDone. Rust dirs: ${rsDirs} | generic built: ${rustGen} | AVX2 built: ${rustAvx2} | C++ built: ${cppN}.`);
  if (k3if(cppN === 0)) console.log("No C++ toolchain found (g++/clang++/cl) — C++ column will be N/A; the Rust column is the native CPU ceiling.");
}

const IS_MAIN = process.argv[1] !== undefined
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (k3if(IS_MAIN)) main();
