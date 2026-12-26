// autoprize.test.mjs - AutoPrize pre-benchmark gates. Run sequentially with --test-concurrency=1.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as host from "../host/autoprize.mjs";
import { buildAutoPrize, compileSource } from "../wasm/build-autoprize.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const NAME = "compiler_autoprize_policy";
const R = host.AUTOPRIZE_REASONS;
const W = "a".repeat(64);
const S = "b".repeat(64);
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const wasmBytes = read("wasm/" + NAME + ".wasm");
const wasm = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes)).exports;
const source = read("src/" + NAME + ".fungi").toString("utf8");

function fixture() {
  return {
    candidate: {
      numerical: {
        operations: 4, ulpPerOperation: 1, ulpBudget: 8, fixedPointError: 2, errorBudget: 10,
        sumAbsMagnitude: 100, resultMagnitude: 50, maxAmplification: 4,
        peakMagnitude: 1000, magnitudeLimit: 2000,
        denormalK3: 1, finiteK3: 1, format: 1, formatK3: 1, roundingK3: 1, residualK3: 1,
      },
      formal: {
        proofK3: 1, invariantK3: 1, executableProofK3: 1,
        witnessHash: W, subjectHash: S, proofEpoch: 7, expiresEpoch: 9,
      },
      compiler: {
        irNodes: 100, irBudget: 200, loopIterations: 16, loopBudget: 32, boundedK3: 1,
        registers: 8, registerBudget: 16, spills: 0, spillBudget: 4,
        instructions: 300, instructionBudget: 500,
        deterministicK3: 1, importCount: 0, noUbK3: 1,
      },
      memory: {
        alignment: 64, baseOffset: 128, simdBytes: 16, cacheLineBytes: 64,
        structStride: 64, structBytes: 48, bufferBytes: 4096,
        accessOffset: 0, accessBytes: 64, linearMemoryBytes: 65536,
        boundsK3: 1, alignedAccessK3: 1, pageBudgetBytes: 4096,
      },
    },
    context: { authorizationK3: 1, currentEpoch: 7, expectedWitnessHash: W, expectedSubjectHash: S },
  };
}

const PILLARS = ["numerical", "formal", "compiler", "memory"];
const mask = (names) => names.reduce((m, n) => {
  assert.equal(typeof R[n], "number", "unknown reason " + n);
  return (m | R[n]) >>> 0;
}, 0);

function changed(pillar, patch) {
  const f = fixture();
  const target = pillar === "context" ? f.context : f.candidate[pillar];
  Object.assign(target, patch);
  return f;
}

function check(h, f, expected, reasons, label = "") {
  const d = h.evaluateAutoPrize(f.candidate, f.context);
  assert.equal(d.verdict, expected, label + " verdict");
  assert.equal(d.admitted, expected === 1, label + " admitted");
  if (reasons !== undefined) {
    assert.equal(d.reasonMask, mask(reasons), label + " reasons: " + d.reasons.join(","));
    assert.deepEqual([...d.reasons], Object.keys(R).filter((n) => reasons.includes(n)), label);
    assert.equal(d.deniedMask, expected === -1 ? d.deniedMask : 0, label + " denied mask");
    if (expected === 1) assert.equal(d.unknownMask, 0, label);
    if (expected === 0) assert.equal(d.unknownMask, mask(reasons), label + " unknown mask");
  }
  return d;
}

// [label, section, patch, expected verdict, exact rejection reasons]
const CASES = [
  ["one operation", "numerical", { operations: 1 }, 1, []],
  ["binary64", "numerical", { format: 2 }, 1, []],
  ["unsupported format", "numerical", { format: 3 }, -1, ["NUMERICAL_MODEL"]],
  ["zero format", "numerical", { format: 0 }, -1, ["NUMERICAL_MODEL"]],
  ["zero operations", "numerical", { operations: 0 }, -1, ["NUMERICAL_ULP", "NUMERICAL_ERROR_BUDGET"]],
  ["too many operations", "numerical", { operations: 4097, ulpPerOperation: 0 }, -1, ["NUMERICAL_ULP", "NUMERICAL_ERROR_BUDGET"]],
  ["maximum operations", "numerical", { operations: 4096, ulpPerOperation: 0 }, 1, []],
  ["negative ulp", "numerical", { ulpPerOperation: -1 }, -1, ["NUMERICAL_ULP", "NUMERICAL_ERROR_BUDGET"]],
  ["ulp input ceiling", "numerical", { ulpPerOperation: 257 }, -1, ["NUMERICAL_ULP", "NUMERICAL_ERROR_BUDGET"]],
  ["ulp at budget", "numerical", { ulpBudget: 4 }, 1, []],
  ["ulp above budget", "numerical", { ulpBudget: 3 }, -1, ["NUMERICAL_ULP"]],
  ["ulp budget ceiling", "numerical", { ulpBudget: 65537 }, -1, ["NUMERICAL_ULP"]],
  ["error at budget", "numerical", { errorBudget: 6 }, 1, []],
  ["error above budget", "numerical", { errorBudget: 5 }, -1, ["NUMERICAL_ERROR_BUDGET"]],
  ["zero error budget", "numerical", { errorBudget: 0 }, -1, ["NUMERICAL_ERROR_BUDGET"]],
  ["negative fixed-point error", "numerical", { fixedPointError: -1 }, -1, ["NUMERICAL_ERROR_BUDGET"]],
  ["fixed-point ceiling", "numerical", { fixedPointError: 1000001 }, -1, ["NUMERICAL_ERROR_BUDGET"]],
  ["cancellation at limit", "numerical", { resultMagnitude: 25 }, 1, []],
  ["cancellation beyond limit", "numerical", { resultMagnitude: 24 }, -1, ["NUMERICAL_CANCELLATION"]],
  ["cancellation remainder denied", "numerical", { sumAbsMagnitude: 101, resultMagnitude: 25 }, -1, ["NUMERICAL_CANCELLATION"]],
  ["cancellation remainder allowed", "numerical", { sumAbsMagnitude: 101, resultMagnitude: 26 }, 1, []],
  ["zero cancellation operands", "numerical", { sumAbsMagnitude: 0, resultMagnitude: 0 }, 1, []],
  ["complete cancellation", "numerical", { resultMagnitude: 0 }, -1, ["NUMERICAL_CANCELLATION"]],
  ["inconsistent cancellation magnitudes", "numerical", { resultMagnitude: 101 }, -1, ["NUMERICAL_CANCELLATION"]],
  ["zero amplification limit", "numerical", { maxAmplification: 0 }, -1, ["NUMERICAL_CANCELLATION"]],
  ["amplification ceiling", "numerical", { maxAmplification: 1025 }, -1, ["NUMERICAL_CANCELLATION"]],
  ["magnitude at limit", "numerical", { peakMagnitude: 2000 }, 1, []],
  ["magnitude overflow", "numerical", { peakMagnitude: 2001 }, -1, ["NUMERICAL_OVERFLOW"]],
  ["negative magnitude", "numerical", { peakMagnitude: -1 }, -1, ["NUMERICAL_OVERFLOW"]],
  ["zero magnitude limit", "numerical", { magnitudeLimit: 0 }, -1, ["NUMERICAL_OVERFLOW"]],
  ["maximum i32 magnitude", "numerical", { peakMagnitude: 2147483647, magnitudeLimit: 2147483647 }, 1, []],

  ["empty witness", "formal", { witnessHash: "" }, 0, ["FORMAL_WITNESS", "HOST_MISSING_INPUT"]],
  ["empty expected witness", "context", { expectedWitnessHash: "" }, 0, ["FORMAL_WITNESS", "HOST_MISSING_INPUT"]],
  ["mismatched witness", "formal", { witnessHash: "c".repeat(64) }, -1, ["FORMAL_WITNESS"]],
  ["last witness bit mismatch", "formal", { witnessHash: "a".repeat(63) + "b" }, -1, ["FORMAL_WITNESS"]],
  ["mismatched subject", "formal", { subjectHash: "c".repeat(64) }, -1, ["FORMAL_WITNESS"]],
  ["malformed witness", "formal", { witnessHash: "A".repeat(64) }, -1, ["FORMAL_WITNESS", "HOST_INVALID_INPUT"]],
  ["zero witness", "formal", { witnessHash: "0".repeat(64) }, -1, ["FORMAL_WITNESS", "HOST_INVALID_INPUT"]],
  ["short witness", "formal", { witnessHash: "a".repeat(63) }, -1, ["FORMAL_WITNESS", "HOST_INVALID_INPUT"]],
  ["stale proof", "formal", { proofEpoch: 6 }, -1, ["FORMAL_EPOCH"]],
  ["future proof", "formal", { proofEpoch: 8 }, -1, ["FORMAL_EPOCH"]],
  ["expiry at current epoch", "formal", { expiresEpoch: 7 }, 1, []],
  ["expired proof", "formal", { expiresEpoch: 6 }, -1, ["FORMAL_EPOCH"]],
  ["zero current epoch", "context", { currentEpoch: 0 }, -1, ["FORMAL_EPOCH"]],
  ["zero proof epoch", "formal", { proofEpoch: 0 }, -1, ["FORMAL_EPOCH"]],

  ["ir at budget", "compiler", { irNodes: 200 }, 1, []],
  ["ir above budget", "compiler", { irNodes: 201 }, -1, ["COMPILER_IR"]],
  ["zero ir", "compiler", { irNodes: 0 }, -1, ["COMPILER_IR"]],
  ["ir ceiling", "compiler", { irNodes: 100000, irBudget: 100000 }, 1, []],
  ["ir above ceiling", "compiler", { irBudget: 100001 }, -1, ["COMPILER_IR"]],
  ["no loops", "compiler", { loopIterations: 0, loopBudget: 0 }, 1, []],
  ["loop at budget", "compiler", { loopIterations: 32 }, 1, []],
  ["loop above budget", "compiler", { loopIterations: 33 }, -1, ["COMPILER_LOOP"]],
  ["unbounded loop", "compiler", { loopIterations: -1 }, -1, ["COMPILER_LOOP"]],
  ["loop above ceiling", "compiler", { loopBudget: 1000001 }, -1, ["COMPILER_LOOP"]],
  ["registers at budget", "compiler", { registers: 16 }, 1, []],
  ["registers above budget", "compiler", { registers: 17 }, -1, ["COMPILER_REGISTER"]],
  ["zero registers", "compiler", { registers: 0 }, -1, ["COMPILER_REGISTER"]],
  ["registers above ceiling", "compiler", { registerBudget: 65 }, -1, ["COMPILER_REGISTER"]],
  ["spills at budget", "compiler", { spills: 4 }, 1, []],
  ["spills above budget", "compiler", { spills: 5 }, -1, ["COMPILER_SPILL"]],
  ["negative spills", "compiler", { spills: -1 }, -1, ["COMPILER_SPILL"]],
  ["spills above ceiling", "compiler", { spillBudget: 10001 }, -1, ["COMPILER_SPILL"]],
  ["instructions at budget", "compiler", { instructions: 500 }, 1, []],
  ["instructions above budget", "compiler", { instructions: 501 }, -1, ["COMPILER_INSTRUCTIONS"]],
  ["zero instructions", "compiler", { instructions: 0 }, -1, ["COMPILER_INSTRUCTIONS"]],
  ["instructions above ceiling", "compiler", { instructionBudget: 1000001 }, -1, ["COMPILER_INSTRUCTIONS"]],
  ["one import", "compiler", { importCount: 1 }, -1, ["COMPILER_IMPORTS"]],
  ["negative imports", "compiler", { importCount: -1 }, -1, ["COMPILER_IMPORTS"]],

  ["zero alignment", "memory", { alignment: 0 }, -1, ["MEMORY_ALIGNMENT", "MEMORY_SIMD_CACHE", "MEMORY_STRIDE", "MEMORY_BUFFER"]],
  ["non-power-of-two alignment", "memory", { alignment: 48 }, -1, ["MEMORY_ALIGNMENT", "MEMORY_SIMD_CACHE", "MEMORY_STRIDE", "MEMORY_BUFFER"]],
  ["negative alignment", "memory", { alignment: -64 }, -1, ["MEMORY_ALIGNMENT", "MEMORY_SIMD_CACHE", "MEMORY_STRIDE", "MEMORY_BUFFER"]],
  ["alignment above ceiling", "memory", { alignment: 131072 }, -1, ["MEMORY_ALIGNMENT", "MEMORY_SIMD_CACHE", "MEMORY_STRIDE", "MEMORY_BUFFER"]],
  ["misaligned base", "memory", { baseOffset: 129 }, -1, ["MEMORY_ALIGNMENT"]],
  ["negative base", "memory", { baseOffset: -64 }, -1, ["MEMORY_ALIGNMENT", "MEMORY_BOUNDS"]],
  ["insufficient cache alignment", "memory", { alignment: 32 }, -1, ["MEMORY_SIMD_CACHE"]],
  ["512-bit SIMD", "memory", { simdBytes: 64 }, 1, []],
  ["256-bit SIMD", "memory", { simdBytes: 32 }, 1, []],
  ["invalid SIMD", "memory", { simdBytes: 8 }, -1, ["MEMORY_SIMD_CACHE", "MEMORY_UNALIGNED"]],
  ["invalid cache line", "memory", { cacheLineBytes: 128 }, -1, ["MEMORY_SIMD_CACHE"]],
  ["zero stride", "memory", { structStride: 0 }, -1, ["MEMORY_STRIDE", "MEMORY_BUFFER"]],
  ["stride smaller than struct", "memory", { structBytes: 65 }, -1, ["MEMORY_STRIDE"]],
  ["zero struct", "memory", { structBytes: 0 }, -1, ["MEMORY_STRIDE"]],
  ["misaligned stride", "memory", { structStride: 96, bufferBytes: 4032 }, -1, ["MEMORY_STRIDE"]],
  ["zero buffer", "memory", { bufferBytes: 0 }, -1, ["MEMORY_BUFFER", "MEMORY_BOUNDS", "MEMORY_PAGES"]],
  ["buffer not stride multiple", "memory", { structStride: 128, bufferBytes: 4160, pageBudgetBytes: 8192 }, -1, ["MEMORY_BUFFER"]],
  ["buffer not alignment multiple", "memory", { structStride: 32, structBytes: 32, bufferBytes: 4064 }, -1, ["MEMORY_STRIDE", "MEMORY_BUFFER"]],
  ["access at buffer end", "memory", { accessOffset: 4032, accessBytes: 64 }, 1, []],
  ["access beyond buffer", "memory", { accessOffset: 4032, accessBytes: 65 }, -1, ["MEMORY_BOUNDS"]],
  ["access starts beyond buffer", "memory", { accessOffset: 4112, accessBytes: 16 }, -1, ["MEMORY_BOUNDS"]],
  ["zero access", "memory", { accessBytes: 0 }, -1, ["MEMORY_BOUNDS"]],
  ["negative access offset", "memory", { accessOffset: -16 }, -1, ["MEMORY_BOUNDS", "MEMORY_UNALIGNED"]],
  ["buffer at linear memory end", "memory", { baseOffset: 61440 }, 1, []],
  ["buffer beyond linear memory", "memory", { baseOffset: 61504 }, -1, ["MEMORY_BOUNDS"]],
  ["base beyond linear memory", "memory", { baseOffset: 65536 }, -1, ["MEMORY_BOUNDS"]],
  ["linear memory not page multiple", "memory", { linearMemoryBytes: 65535 }, -1, ["MEMORY_BOUNDS"]],
  ["unaligned access offset", "memory", { accessOffset: 8 }, -1, ["MEMORY_UNALIGNED"]],
  ["rounded page at budget", "memory", { bufferBytes: 4160, pageBudgetBytes: 8192 }, 1, []],
  ["rounded page above budget", "memory", { bufferBytes: 4160, pageBudgetBytes: 4096 }, -1, ["MEMORY_PAGES"]],
  ["exact page above budget", "memory", { bufferBytes: 8192, pageBudgetBytes: 4096 }, -1, ["MEMORY_PAGES"]],
  ["page budget not rounded", "memory", { pageBudgetBytes: 4097 }, -1, ["MEMORY_PAGES"]],
  ["zero page budget", "memory", { pageBudgetBytes: 0 }, -1, ["MEMORY_PAGES"]],

  ["authorization unknown", "context", { authorizationK3: 0 }, 0, ["AUTHORIZATION"]],
  ["authorization denied", "context", { authorizationK3: -1 }, -1, ["AUTHORIZATION"]],
];

const EVIDENCE = [
  ["numerical", "denormalK3", "NUMERICAL_DENORMAL"],
  ["numerical", "finiteK3", "NUMERICAL_NONFINITE"],
  ["numerical", "formatK3", "NUMERICAL_MODEL"],
  ["numerical", "roundingK3", "NUMERICAL_MODEL"],
  ["numerical", "residualK3", "NUMERICAL_MODEL"],
  ["formal", "proofK3", "FORMAL_PROOF"],
  ["formal", "invariantK3", "FORMAL_INVARIANT"],
  ["formal", "executableProofK3", "FORMAL_INVARIANT"],
  ["compiler", "boundedK3", "COMPILER_LOOP"],
  ["compiler", "deterministicK3", "COMPILER_DETERMINISM"],
  ["compiler", "noUbK3", "COMPILER_UB"],
  ["memory", "boundsK3", "MEMORY_BOUNDS"],
  ["memory", "alignedAccessK3", "MEMORY_UNALIGNED"],
];

function withCopy(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-autoprize-"));
  for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(dir, sub));
  for (const rel of [
    "src/" + NAME + ".fungi", "host/autoprize.mjs", "wasm/" + NAME + ".wasm",
    "wasm/" + NAME + ".wat", "wasm/autoprize-manifest.json",
  ]) fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  return Promise.resolve().then(() => fn(dir)).finally(cleanup);
}

let importSerial = 0;
async function importCopy(dir) {
  importSerial += 1;
  return import(pathToFileURL(path.join(dir, "host", "autoprize.mjs")).href + "?v=" + importSerial);
}

function flipLast(buf) {
  const b = Buffer.from(buf);
  b[b.length - 1] ^= 1;
  return b;
}

function integrityOracle(h, dir) {
  const f = fixture();
  check(h, f, 1, [], "intact copy");
  const artifacts = [
    "wasm/" + NAME + ".wasm", "wasm/autoprize-manifest.json",
    "src/" + NAME + ".fungi", "wasm/" + NAME + ".wat",
  ];
  for (const rel of artifacts) {
    const file = path.join(dir, rel);
    const original = fs.readFileSync(file);
    const variants = [flipLast(original), original.subarray(0, original.length - 1), Buffer.concat([original, Buffer.from([0])])];
    if (rel === "wasm/" + NAME + ".wasm") {
      // A valid custom section changes the bytes while preserving executable behavior.
      const custom = Buffer.concat([original, Buffer.from([0, 2, 1, 120])]);
      assert.equal(WebAssembly.validate(custom), true);
      variants.push(custom);
      // Locate an i32.const in the binary and alter its value only when the result remains valid.
      let sameLength = 0;
      for (let i = original.length - 2; i > 8 && sameLength === 0; i--) {
        if (original[i] === 0x41 && original[i + 1] === 1) {
          const altered = Buffer.from(original);
          altered[i + 1] = 0;
          if (WebAssembly.validate(altered)) {
            variants.push(altered);
            sameLength += 1;
          }
        }
      }
      assert.equal(sameLength, 1);
    }
    try {
      for (const v of variants) {
        fs.writeFileSync(file, v);
        let ran = 0;
        const out = h.runAutoPrizeBenchmark(f.candidate, f.context, () => { ran += 1; });
        assert.equal(out.executed, false, rel);
        assert.equal(ran, 0, rel);
        assert.equal(out.decision.verdict, -1, rel);
        assert.equal(out.decision.reasonMask, R.HOST_INTEGRITY, rel);
      }
      fs.unlinkSync(file);
      check(h, f, -1, ["HOST_INTEGRITY"], "missing " + rel);
    } finally {
      fs.writeFileSync(file, original);
    }
    check(h, f, 1, [], "restored " + rel);
  }
}

function hostOracle(h) {
  check(h, fixture(), 1, [], "happy path");
  for (const [label, p, patch, expected, reasons] of CASES) {
    const f = changed(p, patch);
    const d = check(h, f, expected, reasons, label);
    if (p !== "context") assert.equal(d.pillars[p], expected, label + " pillar");
    let ran = 0;
    const out = h.runAutoPrizeBenchmark(f.candidate, f.context, () => { ran += 1; return 42; });
    assert.equal(out.executed, expected === 1, label + " benchmark execution");
    assert.equal(ran, expected === 1 ? 1 : 0, label + " benchmark calls");
    assert.deepEqual(out.decision, d, label + " benchmark decision");
  }
  for (const [p, field, reason] of EVIDENCE) {
    check(h, changed(p, { [field]: 0 }), 0, [reason], p + "." + field + " unknown");
    check(h, changed(p, { [field]: -1 }), -1, [reason], p + "." + field + " deny");
    check(h, changed(p, { [field]: 2 }), -1, [reason, "HOST_INVALID_INPUT"], p + "." + field + " malformed");
  }
}

test("1. AutoPrize artifacts are pinned, zero-import, and reproducible across two builds", async () => {
  assert.equal(wasmBytes.length, host.AUTOPRIZE_WASM_PIN.bytes);
  assert.equal(sha(wasmBytes), host.AUTOPRIZE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(wasmBytes)).length, 0);
  const first = await compileSource(NAME, source);
  const second = await compileSource(NAME, source);
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wasm, wasmBytes);
  assert.deepEqual(first.wat, read("wasm/" + NAME + ".wat"));
  const manifest = await buildAutoPrize({ write: false });
  assert.equal(manifest.imports, 0);
  assert.equal(first.exports.length, 42);
  assert.equal(first.exports.filter((n) => n.startsWith("ap")).length, 40);
});

test("2. AutoPrize source follows explicit-exit zero-trust control flow", () => {
  assert.equal((source.match(/^pure flow /gm) || []).length, 40);
  assert.equal(/\b(elseif|elif|try|catch|throw|null|NaN)\b|else\s+if/.test(source), false);
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (t.startsWith("if ")) {
      assert.ok(t.endsWith("{") || /\{ return .+ \}$/.test(t), line);
    }
  }
  const matches = source.match(/match [^{]+\{([^]*?)\n  \}/g) || [];
  assert.equal(matches.length, 2);
  for (const m of matches) assert.match(m, /_ => return -1\s*\}$/);
});

test("3. Happy path and every pillar boundary produce exact verdicts and reasons", () => {
  hostOracle(host);
  const d = check(host, fixture(), 1, [], "deterministic");
  assert.deepEqual(d, check(host, fixture(), 1, [], "deterministic repeat"));
  assert.equal(Object.isFrozen(d), true);
  assert.equal(Object.isFrozen(d.pillars), true);
});

test("4. Every missing field withholds and every invalid field denies", () => {
  const base = fixture();
  for (const p of [...PILLARS, "context"]) {
    const obj = p === "context" ? base.context : base.candidate[p];
    for (const field of Object.keys(obj)) {
      const f = fixture();
      const target = p === "context" ? f.context : f.candidate[p];
      delete target[field];
      const d = host.evaluateAutoPrize(f.candidate, f.context);
      assert.equal(d.verdict, 0, "missing " + p + "." + field);
      assert.notEqual(d.unknownMask & R.HOST_MISSING_INPUT, 0, p + "." + field);

      const invalid = field.endsWith("Hash")
        ? [null, undefined, 1, true, {}, []]
        : [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5, "1", true, -0, 2147483648, -2147483649, 1n];
      for (const value of invalid) {
        const g = changed(p, { [field]: value });
        const e = host.evaluateAutoPrize(g.candidate, g.context);
        assert.equal(e.verdict, -1, "invalid " + p + "." + field);
        assert.notEqual(e.deniedMask & R.HOST_INVALID_INPUT, 0, "invalid reason " + p + "." + field);
      }
    }
  }
  for (const p of PILLARS) {
    const f = fixture();
    delete f.candidate[p];
    assert.equal(host.evaluateAutoPrize(f.candidate, f.context).verdict, 0, "missing section " + p);
    f.candidate[p] = null;
    assert.equal(host.evaluateAutoPrize(f.candidate, f.context).verdict, -1, "invalid section " + p);
  }
  assert.equal(host.evaluateAutoPrize(undefined, base.context).verdict, 0);
  assert.equal(host.evaluateAutoPrize(base.candidate, undefined).verdict, 0);
  assert.equal(host.evaluateAutoPrize(null, base.context).verdict, -1);
  assert.equal(host.evaluateAutoPrize(base.candidate, null).verdict, -1);
});

function hostileOracle(h) {
  let reads = 0;
  const g = fixture();
  Object.defineProperty(g.candidate.numerical, "operations", {
    enumerable: true,
    get() { reads += 1; return 4; },
  });
  assert.equal(h.evaluateAutoPrize(g.candidate, g.context).verdict, -1);
  assert.equal(reads, 0);

  const p = fixture();
  const proxied = new Proxy(p.candidate, { get() { reads += 1; return undefined; } });
  assert.equal(h.evaluateAutoPrize(proxied, p.context).verdict, -1);
  assert.equal(reads, 0);

  const extra = fixture();
  extra.candidate.memory.extra = 1;
  check(h, extra, -1, ["HOST_INVALID_INPUT"], "extra field");

  const topExtra = fixture();
  topExtra.candidate.extra = 1;
  check(h, topExtra, -1, ["HOST_INVALID_INPUT"], "extra top-level field");

  const ctxExtra = fixture();
  ctxExtra.context.extra = 1;
  check(h, ctxExtra, -1, ["HOST_INVALID_INPUT"], "extra context field");

  const proto = fixture();
  proto.candidate.memory = Object.assign(Object.create({ inherited: 1 }), proto.candidate.memory);
  assert.equal(h.evaluateAutoPrize(proto.candidate, proto.context).verdict, -1);

  const reserved = fixture();
  Object.defineProperty(reserved.candidate.formal, "__proto__", { value: 1, enumerable: true });
  assert.equal(h.evaluateAutoPrize(reserved.candidate, reserved.context).verdict, -1);

  const symbol = fixture();
  symbol.candidate.compiler[Symbol("extra")] = 1;
  assert.equal(h.evaluateAutoPrize(symbol.candidate, symbol.context).verdict, -1);

  const array = fixture();
  array.candidate.compiler = [];
  assert.equal(h.evaluateAutoPrize(array.candidate, array.context).verdict, -1);
}

test("5. Hostile records are rejected without invoking accessors or proxies", () => {
  hostileOracle(host);
  const f = fixture();
  f.candidate.memory = Object.assign(Object.create(null), f.candidate.memory);
  check(host, f, 1, [], "null-prototype record");
});

function compositeOracle(h) {
  const values = [-1, 0, 1];
  for (const a of values) for (const n of values) for (const f of values) for (const c of values) for (const m of values) {
    const all = [a, n, f, c, m];
    const expected = all.includes(-1) ? -1 : all.includes(0) ? 0 : 1;
    assert.equal(wasm.apCompositeK3(a, n, f, c, m), expected, all.join(","));
  }
  for (let i = 0; i < 5; i++) {
    const args = [1, 1, 1, 1, 1];
    args[i] = 2;
    assert.equal(wasm.apCompositeK3(...args), -1);
  }

  const unknown = fixture();
  unknown.candidate.formal.proofK3 = 0;
  unknown.candidate.memory.alignment = 0;
  const d = check(h, unknown, -1,
    ["FORMAL_PROOF", "MEMORY_ALIGNMENT", "MEMORY_SIMD_CACHE", "MEMORY_STRIDE", "MEMORY_BUFFER"], "deny dominates unknown");
  assert.equal(d.unknownMask, R.FORMAL_PROOF);
  assert.equal(d.deniedMask, mask(["MEMORY_ALIGNMENT", "MEMORY_SIMD_CACHE", "MEMORY_STRIDE", "MEMORY_BUFFER"]));

  const missing = fixture();
  delete missing.candidate.numerical.operations;
  missing.candidate.compiler.importCount = 1;
  check(h, missing, -1, ["NUMERICAL_ULP", "NUMERICAL_ERROR_BUDGET", "COMPILER_IMPORTS", "HOST_MISSING_INPUT"], "missing and denied");

  const invalid = fixture();
  invalid.candidate.numerical.operations = 1.5;
  delete invalid.candidate.memory.alignment;
  const e = h.evaluateAutoPrize(invalid.candidate, invalid.context);
  assert.equal(e.verdict, -1);
  assert.equal(e.pillars.numerical, -1);
  assert.equal(e.pillars.memory, 0);
}

test("6. Composite gate is deny-dominant across all K3 combinations", () => {
  compositeOracle(host);
});

function rawArgs(f, p) {
  const c = f.candidate;
  const x = f.context;
  const derived = {
    ...c[p],
    ...(p === "formal" ? {
      witnessK3: c.formal.witnessHash === x.expectedWitnessHash ? 1 : -1,
      subjectK3: c.formal.subjectHash === x.expectedSubjectHash ? 1 : -1,
      currentEpoch: x.currentEpoch,
    } : {}),
  };
  const name = "ap" + p[0].toUpperCase() + p.slice(1) + "K3";
  const start = source.indexOf("pure flow " + name + "(");
  assert.ok(start >= 0);
  const sig = source.slice(start, source.indexOf(")", start));
  const params = sig.slice(sig.indexOf("(") + 1).split(",").map((s) => s.trim().split(":")[0]);
  return { name, args: params.map((k) => {
    assert.equal(typeof derived[k], "number", name + " parameter " + k);
    return derived[k];
  }) };
}

// Direct WASM probes also exercise values independently of host validation.
const PROBES = [
  ["apEvidenceK3", [1], 1],
  ["apEvidenceK3", [0], 0],
  ["apEvidenceK3", [-1], -1],
  ["apEvidenceK3", [2], -1],
  ["apAndK3", [-1, 0], -1],
  ["apAndK3", [0, 1], 0],
  ["apAndK3", [1, 1], 1],
  ["apUlpsK3", [4, 2, 8], 1],
  ["apUlpsK3", [4, 2, 7], -1],
  ["apErrorBudgetK3", [4, 1, 2, 6], 1],
  ["apErrorBudgetK3", [4, 1, 2, 5], -1],
  ["apCancellationK3", [100, 25, 4], 1],
  ["apCancellationK3", [100, 24, 4], -1],
  ["apOverflowK3", [10, 10], 1],
  ["apOverflowK3", [11, 10], -1],
  ["apNumericalModelK3", [1, 1, 1, 1], 1],
  ["apNumericalModelK3", [3, 1, 1, 1], -1],
  ["apEpochK3", [7, 7, 7], 1],
  ["apEpochK3", [6, 7, 9], -1],
  ["apEpochK3", [7, 7, 6], -1],
  ["apWitnessK3", [1, 1], 1],
  ["apWitnessK3", [0, 1], 0],
  ["apWitnessK3", [1, -1], -1],
  ["apIrK3", [10, 10], 1],
  ["apIrK3", [11, 10], -1],
  ["apLoopK3", [0, 0, 1], 1],
  ["apLoopK3", [1, 2, -1], -1],
  ["apRegisterK3", [17, 16], -1],
  ["apSpillK3", [5, 4], -1],
  ["apInstructionK3", [11, 10], -1],
  ["apImportK3", [0], 1],
  ["apImportK3", [1], -1],
  ["apPowerOfTwoK3", [1], 1],
  ["apPowerOfTwoK3", [65536], 1],
  ["apPowerOfTwoK3", [0], -1],
  ["apBaseAlignmentK3", [64, 64], 1],
  ["apBaseAlignmentK3", [64, 65], -1],
  ["apVectorCacheK3", [64, 16, 64], 1],
  ["apVectorCacheK3", [32, 16, 64], -1],
  ["apStrideK3", [64, 64, 64], 1],
  ["apStrideK3", [64, 96, 64], -1],
  ["apBufferK3", [64, 64, 128], 1],
  ["apBufferK3", [64, 128, 192], -1],
  ["apBoundsK3", [0, 64, 0, 64, 65536, 1], 1],
  ["apBoundsK3", [0, 64, 0, 65, 65536, 1], -1],
  ["apAccessAlignmentK3", [16, 16, 1], 1],
  ["apAccessAlignmentK3", [8, 16, 1], -1],
  ["apPagesK3", [4096, 4096], 1],
  ["apPagesK3", [4097, 4096], -1],
  ["apPagesK3", [4097, 8192], 1],
  ["apCompositeK3", [1, 1, 1, 1, 1], 1],
  ["apCompositeK3", [1, 1, 1, 1, 0], 0],
  ["apCompositeK3", [1, -1, 0, 1, 1], -1],
  ["apCompositeK3", [0, 1, 1, 1, 1], 0],
  ["apMemoryCombineK3", [1, 1, 1, 1, 1, 1, 1], 1],
  ["apMemoryCombineK3", [1, 1, 1, 1, 1, 1, 0], 0],
  ["apFormalCombineK3", [1, 0, -1, 1], -1],
  ["apNumericalReasons", [-1, 0, 1, 1, 1, 1, 1, -1], 1],
  ["apNumericalReasons", [-1, 0, 1, 1, 1, 1, 1, 0], 2],
  ["apMemoryReasons", [1, 1, 1, 1, 1, 1, -1, -1], 2 ** 25],
  ["apAddReason", [0, 1, 2, 1], 2147483647],
];

function wasmOracle(ex) {
  for (const [name, args, expected] of PROBES) {
    assert.equal(ex[name](...args), expected, name + "(" + args.join(",") + ")");
  }
  const f = fixture();
  for (const p of PILLARS) {
    const { name, args } = rawArgs(f, p);
    assert.equal(ex[name](...args), 1, name);
  }
  for (const [label, p, patch, expected] of CASES) {
    if (p === "context") continue;
    if (p === "formal" && (patch.witnessHash !== undefined || patch.subjectHash !== undefined)) continue;
    const { name, args } = rawArgs(changed(p, patch), p);
    assert.equal(ex[name](...args), expected, "direct " + label);
  }
}

test("7. Direct WASM pillars agree with the host and enforce raw input boundaries", () => {
  wasmOracle(wasm);
});

test("8. Benchmark runs only after fresh authorization", () => {
  const f = fixture();
  let calls = 0;
  const first = host.runAutoPrizeBenchmark(f.candidate, f.context, () => { calls += 1; return "done"; });
  assert.equal(first.executed, true);
  assert.equal(first.result, "done");
  f.context.authorizationK3 = -1;
  const second = host.runAutoPrizeBenchmark(f.candidate, f.context, () => { calls += 1; });
  assert.equal(second.executed, false);
  assert.equal(second.decision.verdict, -1);
  assert.equal(calls, 1);
  const g = fixture();
  const invalid = host.runAutoPrizeBenchmark(g.candidate, g.context, undefined);
  assert.equal(invalid.executed, false);
  assert.equal(invalid.decision.verdict, -1);
});

test("9. Tampered or missing artifacts are rejected on every evaluation", async () => {
  await withCopy(async (dir) => {
    const h = await importCopy(dir);
    integrityOracle(h, dir);
  });
});

test("10. Package exports and scripts expose the AutoPrize gate", () => {
  const pkg = JSON.parse(read("package.json").toString("utf8"));
  assert.equal(pkg.exports["./autoprize"], "./host/autoprize.mjs");
  assert.equal(pkg.scripts["build:autoprize-wasm"], "node wasm/build-autoprize.mjs --write");
  assert.equal(pkg.scripts["verify:autoprize-wasm"], "node wasm/build-autoprize.mjs");
  assert.equal(pkg.scripts["test:autoprize"], "node --test --test-concurrency=1 tests/autoprize.test.mjs");
});

// [id, flow, original text, replacement text]
const POLICY_MUTANTS = [
  ["ulp-boundary", "apUlpsK3", "operations * ulpPerOperation > ulpBudget", "operations * ulpPerOperation > ulpBudget + 1"],
  ["error-ignores-fixed-point", "apErrorBudgetK3", "operations * ulpPerOperation + fixedPointError > errorBudget", "operations * ulpPerOperation > errorBudget"],
  ["cancellation-boundary", "apCancellationK3", "if resultMagnitude >= q { return 1 }", "if resultMagnitude >= q - 1 { return 1 }"],
  ["overflow-boundary", "apOverflowK3", "if peakMagnitude > magnitudeLimit { return -1 }", "if peakMagnitude < 0 { return -1 }"],
  ["unsupported-format", "apNumericalModelK3", "if format != 2 { return -1 }", "if format != 2 { return 1 }"],
  ["unknown-evidence-allows", "apEvidenceK3", "if v == 0 { return 0 }", "if v == 0 { return 1 }"],
  ["stale-epoch", "apEpochK3", "if proofEpoch != currentEpoch { return -1 }", "if proofEpoch > currentEpoch { return -1 }"],
  ["expired-proof", "apEpochK3", "if currentEpoch > expiresEpoch { return -1 }", "if currentEpoch > expiresEpoch { return 1 }"],
  ["witness-subject-ignored", "apWitnessK3", "apEvidenceK3(subjectK3)", "1"],
  ["compiler-budget", "apBudgetK3", "if value > budget { return -1 }", "if value > budget { return 1 }"],
  ["unbounded-loop", "apLoopK3", "apEvidenceK3(boundedK3)", "1"],
  ["imports-allowed", "apImportK3", "if importCount != 0 { return -1 }", "if importCount > 1 { return -1 }"],
  ["zero-alignment", "apPowerOfTwoK3", "1 => return 1", "0 => return 1\n    1 => return 1"],
  ["base-misalignment", "apBaseAlignmentK3", "if baseOffset % alignment != 0 { return -1 }", "if baseOffset % alignment > 1 { return -1 }"],
  ["cache-alignment", "apVectorCacheK3", "if alignment % cacheLineBytes != 0 { return -1 }", "if alignment % cacheLineBytes > 32 { return -1 }"],
  ["stride-alignment", "apStrideK3", "if structStride % alignment != 0 { return -1 }", "if structStride % alignment > 32 { return -1 }"],
  ["buffer-stride", "apBufferK3", "if bufferBytes % structStride != 0 { return -1 }", "if bufferBytes % structStride > 64 { return -1 }"],
  ["access-bounds", "apBoundsK3", "if accessBytes > bufferBytes - accessOffset { return -1 }", "if accessBytes > bufferBytes - accessOffset { return 1 }"],
  ["unaligned-access", "apAccessAlignmentK3", "if accessOffset % simdBytes != 0 { return -1 }", "if accessOffset % simdBytes > 8 { return -1 }"],
  ["page-rounding", "apPagesK3", "if bufferBytes + (4096 - remainder) > pageBudgetBytes { return -1 }", "if bufferBytes > pageBudgetBytes + 64 { return -1 }"],
  ["composite-unknown", "apCompositeK3", "return apAndK3(c, apEvidenceK3(memoryK3))", "return apAndK3(c, 1)"],
  ["deny-loses-dominance", "apAndK3", "if a == -1 { return -1 }", "if a == -1 { return 0 }"],
  ["reason-bit-lost", "apMemoryReasons", "c6, mode, " + 2 ** 25, "c6, mode, " + 2 ** 24],
];

function mutateFlow(src, name, find, edit) {
  const start = src.indexOf("pure flow " + name + "(");
  assert.ok(start >= 0, "missing flow " + name);
  const next = src.indexOf("\npure flow ", start + 1);
  const end = next < 0 ? src.length : next;
  const body = src.slice(start, end);
  assert.equal(body.split(find).length - 1, 1, name + " mutation anchor: " + find);
  return src.slice(0, start) + body.replace(find, () => edit) + src.slice(end);
}

function assertKilled(id, fn) {
  let killed = false;
  try {
    fn();
  } catch (err) {
    if (err && err.code === "ERR_ASSERTION") killed = true;
    else throw err;
  }
  assert.equal(killed, true, id + " survived");
}

test("11. Targeted .fungi mutants recompiled to WASM are all killed", async (t) => {
  let killed = 0;
  const failures = [];
  for (const [id, name, find, edit] of POLICY_MUTANTS) {
    try {
      const mutated = mutateFlow(source, name, find, edit);
      const built = await compileSource(NAME, mutated);
      const mod = new WebAssembly.Module(built.wasm);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, id);
      const ex = new WebAssembly.Instance(mod).exports;
      assert.notDeepEqual(built.wasm, wasmBytes, id);
      assertKilled(id, () => wasmOracle(ex));
      killed += 1;
    } catch (err) {
      failures.push(id + ": " + String(err && err.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, POLICY_MUTANTS.length);
  t.diagnostic("policy mutants killed: " + killed + "/" + POLICY_MUTANTS.length);
});

const HOST_MUTANTS = [
  ["host-ignore-size-and-hash", "if (!matchesPin(wasm, AUTOPRIZE_WASM_PIN))", "if (false)", "integrity"],
  ["host-ignore-wasm-hash", "if (sha256(bytes) !== pin.sha256) return false;", "if (false) return false;", "integrity"],
  ["host-ignore-manifest", "if (sha256(manifestBytes) !== MANIFEST_SHA256)", "if (false)", "integrity"],
  ["host-ignore-source", "if (!matchesPin(readArtifact(pin.path), pin))", "if (false)", "integrity"],
  ["host-integrity-failure-allows", 'return failure("HOST_INTEGRITY");', 'return result(1, { numerical: 1, formal: 1, compiler: 1, memory: 1 }, 0, 0);', "integrity"],
  ["host-accept-noninteger", "typeof v === \"number\" && Number.isInteger(v)", "typeof v === \"number\"", "validation"],
  ["host-missing-allows", "      let v = inputState;", "      let v = inputState === 0 ? 1 : inputState;", "validation"],
  ["host-ignore-witness-mismatch", "if (a !== b) return -1;", "if (a !== b) return 1;", "policy"],
  ["host-ignore-extra-keys","if (typeof k !== \"string\" || !keys.includes(k)) state = -1;\n  }\n  for (const k of keys) {\n    const d = Object.getOwnPropertyDescriptor(obj, k);\n    if (d === undefined) {","if (false) state = -1;\n  }\n  for (const k of keys) {\n    const d = Object.getOwnPropertyDescriptor(obj, k);\n    if (d === undefined) {","hostile"],
  ["host-ignore-top-extra-keys","let state = 1;\n  for (const k of Reflect.ownKeys(obj)) {\n    if (typeof k !== \"string\" || !keys.includes(k)) state = -1;","let state = 1;\n  for (const k of Reflect.ownKeys(obj)) {\n    if (false) state = -1;","hostile"],
  ["host-benchmark-bypass", "if (decision.verdict !== 1) {", "if (decision.verdict === -1 && decision.reasonMask === 0) {", "policy"],
  ["host-ignore-authorization", "const authorization = ctx.states.authorizationK3 === 1 ? ctx.values.authorizationK3 : ctx.states.authorizationK3;", "const authorization = 1;", "policy"],
  ["host-drop-denied-reasons", 'deniedMask |= callMask(ex, "ap" + capitalize(p) + "Reasons", [...verdicts, -1]);', "deniedMask |= 0;", "policy"],
  ["host-allow-accessors","      states[k] = 1;\n      values[k] = d.value;","      states[k] = 1;\n      values[k] = d.value;\n    }\n    if (!(\"value\" in d)) {\n      states[k] = 1;\n      values[k] = obj[k];","hostile"],
];

test("12. Targeted host bypass mutants are all killed", async (t) => {
  const original = read("host/autoprize.mjs").toString("utf8");
  let killed = 0;
  for (const [id, find, edit, kind] of HOST_MUTANTS) {
    assert.equal(original.split(find).length - 1, 1, id + " mutation anchor");
    await withCopy(async (dir) => {
      fs.writeFileSync(path.join(dir, "host", "autoprize.mjs"), original.replace(find, () => edit), "utf8");
      const h = await importCopy(dir);
      let failure = false;
      try {
        if (kind === "integrity") integrityOracle(h, dir);
        else if (kind === "hostile") hostileOracle(h);
        else if (kind === "validation") {
          const g = changed("numerical", { operations: 1.5 });
          const e = h.evaluateAutoPrize(g.candidate, g.context);
          assert.equal(e.verdict, -1);
          assert.equal(e.reasonMask, mask(["NUMERICAL_ULP", "NUMERICAL_ERROR_BUDGET", "HOST_INVALID_INPUT"]));
          const m = fixture();
          delete m.candidate.numerical.peakMagnitude;
          const d = h.evaluateAutoPrize(m.candidate, m.context);
          assert.equal(d.verdict, 0);
          assert.equal(d.pillars.numerical, 0);
          assert.equal(d.reasonMask, mask(["NUMERICAL_OVERFLOW", "HOST_MISSING_INPUT"]));
        } else hostOracle(h);
      } catch (err) {
        if (err && err.code === "ERR_ASSERTION") failure = true;
        else throw err;
      }
      assert.equal(failure, true, id + " survived");
      killed += 1;
    });
  }
  assert.equal(killed, HOST_MUTANTS.length);
  t.diagnostic("host mutants killed: " + killed + "/" + HOST_MUTANTS.length);
});
