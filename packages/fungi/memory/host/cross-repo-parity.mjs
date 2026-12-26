// Cross-repo parity & #06 SLIDE Int64 V2-C/V2-F + M01-M20 verification harness.
// Standalone zero-dependency host adapter: no TS-package imports, no regexes, no Set/Map.
// Strictly read-only on sibling SLIDE and lyth-weaver repositories.

import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const THIS_DIR = fileURLToPath(new URL(".", import.meta.url));
const DEFAULT_GITHUB_ROOT = resolve(THIS_DIR, "..", "..", "..", "..", "..");

export const CROSS_REPO_PARITY_WASM_URL = new URL("../wasm/cross_repo_parity_gate.wasm", import.meta.url);
export const CROSS_REPO_PARITY_WASM_PIN = Object.freeze({
  file: "cross_repo_parity_gate.wasm",
  size: 1850,
  sha256: "dd3a0111be4e5a383629e915265143f7718d475da30ca5ef6503ab405ee7c153",
  imports: 0,
});

export const CROSS_REPO_PARITY_REFS = Object.freeze({
  galerinaWasmPin: CROSS_REPO_PARITY_WASM_PIN,
  slide: Object.freeze({
    repoName: "SLIDE",
    expectedCommit: "061b13071efef572f5ce8bbe7565a57bba96e5c8",
    files: Object.freeze([
      "src/k3-wire.mjs",
      "src/int-width-boundary.mjs",
      "src/v2c-int64-executor.mjs",
      "src/v2f-wasm-int64-adapter.mjs",
      "src/v2-int64-gir.mjs",
      "src/linear-memory-bounds.mjs",
      "src/retained-handle-withdrawal.mjs",
    ]),
  }),
  lythWeaver: Object.freeze({
    repoName: "lyth-weaver",
    expectedCommit: "fd83ac7b224daadd55579cb2ed3944e9658d8134",
    files: Object.freeze([
      "tools/weaver-lab/k3.ts",
      "tools/weaver-lab/k3-vector.ts",
      "tools/capability/isolated-rope.ts",
      "tools/capability/strand-worker.mjs",
      "tools/route/scalar-route-binding.ts",
    ]),
  }),
});

export const I64_MIN = -(1n << 63n);
export const I64_MAX = (1n << 63n) - 1n;
export const U64_MAX = (1n << 64n) - 1n;
export const I32_MIN = -(1n << 31n);
export const I32_MAX = (1n << 31n) - 1n;

export function scrubBytes(buf) {
  if (!buf) return;
  if (buf instanceof Uint8Array) {
    buf.fill(0);
    return;
  }
  if (buf instanceof ArrayBuffer) {
    new Uint8Array(buf).fill(0);
    return;
  }
  if (ArrayBuffer.isView(buf)) {
    new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).fill(0);
  }
}

function scrubWasmMemory(exportsObj) {
  if (!exportsObj || !exportsObj.memory || !(exportsObj.memory instanceof WebAssembly.Memory)) {
    return;
  }
  new Uint8Array(exportsObj.memory.buffer).fill(0);
}

export function loadPinnedCrossRepoParityWasm(
  url = CROSS_REPO_PARITY_WASM_URL,
  expectedSize = CROSS_REPO_PARITY_WASM_PIN.size,
  expectedSha256 = CROSS_REPO_PARITY_WASM_PIN.sha256,
) {
  let fd;
  let buffer;
  try {
    if (typeof expectedSize !== "number" || !Number.isInteger(expectedSize) || expectedSize <= 0) {
      return false;
    }
    if (typeof expectedSha256 !== "string" || expectedSha256.length !== 64) {
      return false;
    }
    fd = openSync(url, "r");
    buffer = Buffer.alloc(expectedSize + 1);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    if (count !== expectedSize) return false;
    const bytes = buffer.subarray(0, count);
    if (createHash("sha256").update(bytes).digest("hex") !== expectedSha256) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const mod = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(mod).length !== 0) return false;
    return new WebAssembly.Instance(mod).exports;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
    scrubBytes(buffer);
  }
}

function withPinnedWasm(fn, injectedExports) {
  const exportsObj = injectedExports || loadPinnedCrossRepoParityWasm();
  if (!exportsObj) return -1;
  try {
    return fn(exportsObj);
  } finally {
    if (!injectedExports) {
      scrubWasmMemory(exportsObj);
    }
  }
}

function toInt(v) {
  if (typeof v !== "number" || !Number.isInteger(v)) return 0;
  return v | 0;
}

function readGitHeadReadOnly(repoRoot) {
  try {
    const gitDir = join(repoRoot, ".git");
    const headPath = join(gitDir, "HEAD");
    if (!existsSync(headPath)) return null;
    const raw = readFileSync(headPath, "utf8").trim();
    if (!raw.startsWith("ref:")) {
      return raw.length >= 7 ? raw : null;
    }
    const refName = raw.slice(4).trim();
    const looseRefPath = join(gitDir, ...refName.split("/"));
    if (existsSync(looseRefPath)) {
      return readFileSync(looseRefPath, "utf8").trim();
    }
    const packedPath = join(gitDir, "packed-refs");
    if (existsSync(packedPath)) {
      const lines = readFileSync(packedPath, "utf8").split("\n");
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i].trim();
        if (!line || line.startsWith("#") || line.startsWith("^")) continue;
        const spaceIdx = line.indexOf(" ");
        if (spaceIdx > 0 && line.slice(spaceIdx + 1).trim() === refName) {
          return line.slice(0, spaceIdx).trim();
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

function wireToInternal(wire) {
  if (wire === 1) return 1;
  if (wire === -1) return -1;
  if (wire === -128) return 0;
  return 0;
}

// ============================================================================
// Direct WASM Parity Gate Wrappers
// ============================================================================

export function parityK3DomainOk(v, wasmExports) {
  return withPinnedWasm((w) => w.parityK3DomainOk(toInt(v)), wasmExports);
}

export function parityK3And(a, b, wasmExports) {
  return withPinnedWasm((w) => w.parityK3And(toInt(a), toInt(b)), wasmExports);
}

export function parityK3Or(a, b, wasmExports) {
  return withPinnedWasm((w) => w.parityK3Or(toInt(a), toInt(b)), wasmExports);
}

export function parityK3WireValid(wire, wasmExports) {
  return withPinnedWasm((w) => w.parityK3WireValid(toInt(wire)), wasmExports);
}

export function parityK3WireDecodeGate(wire, wasmExports) {
  return withPinnedWasm((w) => w.parityK3WireDecodeGate(toInt(wire)), wasmExports);
}

export function evaluateInt64CarrierGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.int64CarrierGate(
        toInt(input.isSigned64),
        toInt(input.isUnsigned64),
        toInt(input.isBigIntCarrier),
        toInt(input.isNumberCarrier),
        toInt(input.inRange),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateInt64NarrowToI32Gate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.int64NarrowToI32Gate(
        toInt(input.inI32Range),
        toInt(input.silentTruncationAttempted),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateInt64CheckedArithmeticGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.int64CheckedArithmeticGate(
        toInt(input.opClass),
        toInt(input.divByZero),
        toInt(input.shiftOutOfRange),
        toInt(input.overflow),
        toInt(input.underflow),
        toInt(input.silentWrapAttempted),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateInt64V2cV2fRouteParityGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.int64V2cV2fRouteParityGate(
        toInt(input.v2cVerdict),
        toInt(input.v2fVerdict),
        toInt(input.galerinaVerdict),
        toInt(input.valueMatch),
        toInt(input.failureIdMatch),
        toInt(input.zeroImportWasmVerified),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateM03GenerationParityGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.m03GenerationParityGate(
        toInt(input.galerinaGen),
        toInt(input.slideGen),
        toInt(input.lythGen),
        toInt(input.maxGen),
        toInt(input.ownerIssued),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateM05SecretCustodyParityGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.m05SecretCustodyParityGate(
        toInt(input.tracked),
        toInt(input.copyBytes),
        toInt(input.maxCopyBytes),
        toInt(input.consumerBounded),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateM08HandleRetentionParityGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.m08HandleRetentionParityGate(
        toInt(input.retainedHandles),
        toInt(input.maxRetainedHandles),
        toInt(input.retainedBytes),
        toInt(input.maxRetainedBytes),
        toInt(input.quarantineCharged),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateM01ToM20InvariantParityGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.m01ToM20InvariantParityGate(
        toInt(input.invariantId),
        toInt(input.galerinaVerdict),
        toInt(input.slideVerdict),
        toInt(input.lythVerdict),
        toInt(input.predicateDefined),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

export function evaluateParitySuiteAdmissionGate(input, wasmExports) {
  return withPinnedWasm(
    (w) =>
      w.paritySuiteAdmissionGate(
        toInt(input.allVectorsMatched),
        toInt(input.slideRepoPresent),
        toInt(input.lythRepoPresent),
        toInt(input.wasmPinVerified),
        toInt(input.upstreamDriftDetected),
        toInt(input.evidenceComplete),
      ),
    wasmExports,
  );
}

// ============================================================================
// Live Read-Only #06 SLIDE Int64 V2-C / V2-F Route Parity Verifier
// ============================================================================

export async function verifySlideInt64V2cV2fParity(options = {}) {
  const slideRoot = options.slideRoot || join(DEFAULT_GITHUB_ROOT, "SLIDE");
  const wasmExports = options.wasmExports || loadPinnedCrossRepoParityWasm();
  const wasmPinVerified = wasmExports ? 1 : -1;

  const slideHead = readGitHeadReadOnly(slideRoot);
  const missingFiles = [];
  for (let i = 0; i < CROSS_REPO_PARITY_REFS.slide.files.length; i += 1) {
    const rel = CROSS_REPO_PARITY_REFS.slide.files[i];
    if (!existsSync(join(slideRoot, rel))) {
      missingFiles.push(rel);
    }
  }
  const slidePresent = existsSync(slideRoot) && missingFiles.length === 0;

  if (!wasmExports) {
    return Object.freeze({
      verdict: -1,
      wasmPinVerified: false,
      slidePresent,
      slideHead,
      missingFiles,
      checkedVectors: 0,
      mismatches: 1,
      vectors: Object.freeze([]),
    });
  }

  try {
    if (!slidePresent) {
      const verdict = evaluateParitySuiteAdmissionGate(
        {
          allVectorsMatched: 0,
          slideRepoPresent: 0,
          lythRepoPresent: 1,
          wasmPinVerified,
          upstreamDriftDetected: 0,
          evidenceComplete: 0,
        },
        wasmExports,
      );
      return Object.freeze({
        verdict,
        wasmPinVerified: true,
        slidePresent: false,
        slideHead,
        missingFiles,
        checkedVectors: 0,
        mismatches: 0,
        vectors: Object.freeze([]),
      });
    }

    const intWidthMod = await import(pathToFileURL(join(slideRoot, "src/int-width-boundary.mjs")).href);
    const v2cMod = await import(pathToFileURL(join(slideRoot, "src/v2c-int64-executor.mjs")).href);
    const v2fMod = await import(pathToFileURL(join(slideRoot, "src/v2f-wasm-int64-adapter.mjs")).href);

    const results = [];
    let mismatches = 0;

    // 1. Carrier & domain vectors
    const carrierCases = [
      { label: "int64_max_bigint", type: "Int64", value: I64_MAX, isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, expected: 1 },
      { label: "int64_min_bigint", type: "Int64", value: I64_MIN, isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, expected: 1 },
      { label: "uint64_zero_bigint", type: "UInt64", value: 0n, isSigned64: 0, isUnsigned64: 1, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, expected: 1 },
      { label: "uint64_max_bigint", type: "UInt64", value: U64_MAX, isSigned64: 0, isUnsigned64: 1, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, expected: 1 },
      { label: "int64_overflow_bigint", type: "Int64", value: I64_MAX + 1n, isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: -1, expected: -1 },
      { label: "int64_underflow_bigint", type: "Int64", value: I64_MIN - 1n, isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: -1, expected: -1 },
      { label: "uint64_underflow_bigint", type: "UInt64", value: -1n, isSigned64: 0, isUnsigned64: 1, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: -1, expected: -1 },
      { label: "uint64_overflow_bigint", type: "UInt64", value: U64_MAX + 1n, isSigned64: 0, isUnsigned64: 1, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: -1, expected: -1 },
      { label: "int64_number_carrier_refused", type: "Int64", value: 42, isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 0, isNumberCarrier: 1, inRange: 1, expected: -1 },
      { label: "int64_number_unsafe_precision_refused", type: "Int64", value: Number.MAX_SAFE_INTEGER + 2, isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 0, isNumberCarrier: 1, inRange: 1, expected: -1 },
      { label: "int128_unknown_type_preserved", type: "Int128", value: 1n, isSigned64: 0, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 0, expected: 0 },
      { label: "int64_unknown_string_carrier_preserved", type: "Int64", value: "42", isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 0, isNumberCarrier: 0, inRange: 0, expected: 0 },
    ];

    for (let i = 0; i < carrierCases.length; i += 1) {
      const c = carrierCases[i];
      const slideRes = intWidthMod.admitSlideInteger(c.value, c.type);
      const slideInternal = wireToInternal(slideRes.verdict);
      const galVerdict = evaluateInt64CarrierGate(
        {
          isSigned64: c.isSigned64,
          isUnsigned64: c.isUnsigned64,
          isBigIntCarrier: c.isBigIntCarrier,
          isNumberCarrier: c.isNumberCarrier,
          inRange: c.inRange,
          evidenceComplete: 1,
        },
        wasmExports,
      );
      const ok = slideInternal === c.expected && galVerdict === c.expected;
      if (!ok) mismatches += 1;
      results.push(Object.freeze({
        category: "carrier",
        label: c.label,
        slideVerdict: slideInternal,
        slideWire: slideRes.verdict,
        slideReason: slideRes.reason,
        galerinaVerdict: galVerdict,
        expected: c.expected,
        matched: ok,
      }));
    }

    // 2. Narrowing / silent-truncation rejection vectors
    const narrowCases = [
      { label: "narrow_i32_max_ok", from: "Int64", value: I32_MAX, inI32Range: 1, expected: 1 },
      { label: "narrow_i32_min_ok", from: "Int64", value: I32_MIN, inI32Range: 1, expected: 1 },
      { label: "narrow_i32_max_plus_1_refused", from: "Int64", value: I32_MAX + 1n, inI32Range: -1, expected: -1 },
      { label: "narrow_i32_min_minus_1_refused", from: "Int64", value: I32_MIN - 1n, inI32Range: -1, expected: -1 },
      { label: "narrow_u64_max_refused", from: "UInt64", value: U64_MAX, inI32Range: -1, expected: -1 },
    ];

    for (let i = 0; i < narrowCases.length; i += 1) {
      const c = narrowCases[i];
      const slideRes = intWidthMod.convertSlideInteger(c.value, c.from, "Int32");
      const slideInternal = wireToInternal(slideRes.verdict);
      const galVerdict = evaluateInt64NarrowToI32Gate(
        {
          inI32Range: c.inI32Range,
          silentTruncationAttempted: 0,
          evidenceComplete: 1,
        },
        wasmExports,
      );
      const ok = slideInternal === c.expected && galVerdict === c.expected;
      if (!ok) mismatches += 1;
      results.push(Object.freeze({
        category: "narrowing",
        label: c.label,
        slideVerdict: slideInternal,
        slideReason: slideRes.reason,
        galerinaVerdict: galVerdict,
        expected: c.expected,
        matched: ok,
      }));
    }

    // 3. Live V2-C vs V2-F WASM route parity vectors
    const routeCases = [
      { label: "v2_i64_add_max_ok", req: { type: "Int64", op: "ADD", left: I64_MAX - 1n, right: 1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, expected: 1, expectedText: "9223372036854775807" },
      { label: "v2_i64_add_overflow", req: { type: "Int64", op: "ADD", left: I64_MAX, right: 1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 1, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-OVERFLOW" },
      { label: "v2_i64_sub_underflow", req: { type: "Int64", op: "SUB", left: I64_MIN, right: 1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 1, expected: -1, expectedFailure: "SLIDE-INT64-UNDERFLOW" },
      { label: "v2_i64_div_min_neg1_overflow", req: { type: "Int64", op: "DIV", left: I64_MIN, right: -1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 1, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-OVERFLOW" },
      { label: "v2_i64_rem_min_neg1_overflow", req: { type: "Int64", op: "REM", left: I64_MIN, right: -1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 1, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-OVERFLOW" },
      { label: "v2_i64_div_zero", req: { type: "Int64", op: "DIV", left: 7n, right: 0n }, opClass: 1, divByZero: 1, shiftOutOfRange: 0, overflow: 0, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-DIV-ZERO" },
      { label: "v2_i64_shl_64_range", req: { type: "Int64", op: "SHL", left: 1n, right: 64n }, opClass: 3, divByZero: 0, shiftOutOfRange: 1, overflow: 0, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-SHIFT-RANGE" },
      { label: "v2_u64_add_overflow", req: { type: "UInt64", op: "ADD", left: U64_MAX, right: 1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 1, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-OVERFLOW" },
      { label: "v2_u64_sub_underflow", req: { type: "UInt64", op: "SUB", left: 0n, right: 1n }, opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 1, expected: -1, expectedFailure: "SLIDE-INT64-UNDERFLOW" },
      { label: "v2_i64_add_wrap_explicit", req: { type: "Int64", op: "ADD_WRAP", left: I64_MAX, right: 1n }, opClass: 2, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, expected: 1, expectedText: "-9223372036854775808" },
      { label: "v2_i64_invalid_alias_op", req: { type: "Int64", op: "ADD_UNCHECKED", left: 1n, right: 2n }, opClass: -1, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT64-INVALID-OP" },
      { label: "v2_i64_number_carrier_route", req: { type: "Int64", op: "ADD", left: 1, right: 2 }, opClass: -1, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, expected: -1, expectedFailure: "SLIDE-INT-003" },
    ];

    for (let i = 0; i < routeCases.length; i += 1) {
      const c = routeCases[i];
      const v2cRes = v2cMod.executeV2CInt64(c.req);
      const v2fPrep = v2fMod.prepareV2FWasmInt64Adapter(c.req);
      let v2fRes = v2fPrep;
      let zeroImportWasmVerified = 1;
      if (v2fPrep.verdict === 1 && v2fPrep.artifact) {
        if (v2fPrep.artifact.wasmBytes instanceof Uint8Array) {
          const mod = new WebAssembly.Module(v2fPrep.artifact.wasmBytes);
          zeroImportWasmVerified = WebAssembly.Module.imports(mod).length === 0 ? 1 : -1;
        }
        v2fRes = v2fMod.executeV2FWasmInt64Adapter(v2fPrep.artifact, c.req);
      }

      const v2cInternal = wireToInternal(v2cRes.verdict);
      const v2fInternal = wireToInternal(v2fRes.verdict);
      const galVerdict = evaluateInt64CheckedArithmeticGate(
        {
          opClass: c.opClass,
          divByZero: c.divByZero,
          shiftOutOfRange: c.shiftOutOfRange,
          overflow: c.overflow,
          underflow: c.underflow,
          silentWrapAttempted: 0,
          evidenceComplete: 1,
        },
        wasmExports,
      );

      const valueMatch = v2cInternal === 1
        ? (v2cRes.valueText === v2fRes.valueText && v2cRes.valueText === c.expectedText ? 1 : -1)
        : 1;
      const failureIdMatch = v2cInternal === -1
        ? (v2cRes.failureId === v2fRes.failureId && v2cRes.failureId === c.expectedFailure ? 1 : -1)
        : 1;

      const parityGate = evaluateInt64V2cV2fRouteParityGate(
        {
          v2cVerdict: v2cInternal,
          v2fVerdict: v2fInternal,
          galerinaVerdict: galVerdict,
          valueMatch,
          failureIdMatch,
          zeroImportWasmVerified,
          evidenceComplete: 1,
        },
        wasmExports,
      );

      const ok = parityGate === 1 && v2cInternal === c.expected && v2fInternal === c.expected && galVerdict === c.expected;
      if (!ok) mismatches += 1;
      results.push(Object.freeze({
        category: "v2c_v2f_route",
        label: c.label,
        v2cVerdict: v2cInternal,
        v2fVerdict: v2fInternal,
        galerinaVerdict: galVerdict,
        v2cFailureId: v2cRes.failureId,
        v2fFailureId: v2fRes.failureId,
        v2cValueText: v2cRes.valueText,
        v2fValueText: v2fRes.valueText,
        parityGate,
        expected: c.expected,
        matched: ok,
      }));
    }

    const overallVerdict = evaluateParitySuiteAdmissionGate(
      {
        allVectorsMatched: mismatches === 0 ? 1 : -1,
        slideRepoPresent: 1,
        lythRepoPresent: 1,
        wasmPinVerified,
        upstreamDriftDetected: 0,
        evidenceComplete: 1,
      },
      wasmExports,
    );

    return Object.freeze({
      verdict: overallVerdict,
      wasmPinVerified: true,
      slidePresent: true,
      slideHead,
      slideHeadMatchesExpected: slideHead === CROSS_REPO_PARITY_REFS.slide.expectedCommit,
      missingFiles: Object.freeze([]),
      checkedVectors: results.length,
      mismatches,
      vectors: Object.freeze(results),
    });
  } finally {
    if (!options.wasmExports) {
      scrubWasmMemory(wasmExports);
    }
  }
}

// ============================================================================
// Live Read-Only M01-M20 Cross-Repo Parity Verifier (Galerina <-> SLIDE <-> lyth-weaver)
// ============================================================================

export async function verifyM01ToM20CrossRepoParity(options = {}) {
  const slideRoot = options.slideRoot || join(DEFAULT_GITHUB_ROOT, "SLIDE");
  const lythRoot = options.lythRoot || join(DEFAULT_GITHUB_ROOT, "lyth-weaver");
  const wasmExports = options.wasmExports || loadPinnedCrossRepoParityWasm();
  const wasmPinVerified = wasmExports ? 1 : -1;

  const slideHead = readGitHeadReadOnly(slideRoot);
  const lythHead = readGitHeadReadOnly(lythRoot);

  const slideMissing = [];
  for (let i = 0; i < CROSS_REPO_PARITY_REFS.slide.files.length; i += 1) {
    const rel = CROSS_REPO_PARITY_REFS.slide.files[i];
    if (!existsSync(join(slideRoot, rel))) slideMissing.push(rel);
  }
  const lythMissing = [];
  for (let i = 0; i < CROSS_REPO_PARITY_REFS.lythWeaver.files.length; i += 1) {
    const rel = CROSS_REPO_PARITY_REFS.lythWeaver.files[i];
    if (!existsSync(join(lythRoot, rel))) lythMissing.push(rel);
  }

  const slidePresent = existsSync(slideRoot) && slideMissing.length === 0;
  const lythPresent = existsSync(lythRoot) && lythMissing.length === 0;

  if (!wasmExports) {
    return Object.freeze({
      verdict: -1,
      wasmPinVerified: false,
      slidePresent,
      lythPresent,
      slideHead,
      lythHead,
      k3WireChecked: 0,
      mInvariantsChecked: 0,
      mismatches: 1,
      invariants: Object.freeze([]),
    });
  }

  try {
    if (!slidePresent || !lythPresent) {
      const verdict = evaluateParitySuiteAdmissionGate(
        {
          allVectorsMatched: 0,
          slideRepoPresent: slidePresent ? 1 : 0,
          lythRepoPresent: lythPresent ? 1 : 0,
          wasmPinVerified,
          upstreamDriftDetected: 0,
          evidenceComplete: 0,
        },
        wasmExports,
      );
      return Object.freeze({
        verdict,
        wasmPinVerified: true,
        slidePresent,
        lythPresent,
        slideHead,
        lythHead,
        slideMissing,
        lythMissing,
        k3WireChecked: 0,
        mInvariantsChecked: 0,
        mismatches: 0,
        invariants: Object.freeze([]),
      });
    }

    const slideK3 = await import(pathToFileURL(join(slideRoot, "src/k3-wire.mjs")).href);
    const slideBounds = await import(pathToFileURL(join(slideRoot, "src/linear-memory-bounds.mjs")).href);
    const lythK3 = await import(pathToFileURL(join(lythRoot, "tools/weaver-lab/k3.ts")).href);

    let mismatches = 0;

    // 1. K3 Wire Sentinel Parity (-1, -128, +1, and bare 0 refusal)
    const k3WireCases = [
      { wire: -1, expectedValid: 1, expectedInternal: -1 },
      { wire: -128, expectedValid: 1, expectedInternal: 0 },
      { wire: 1, expectedValid: 1, expectedInternal: 1 },
      { wire: 0, expectedValid: 0, expectedInternal: -1 },
    ];
    for (let i = 0; i < k3WireCases.length; i += 1) {
      const c = k3WireCases[i];
      const galValid = parityK3WireValid(c.wire, wasmExports);
      const galDecoded = parityK3WireDecodeGate(c.wire, wasmExports);
      const slideOk = c.wire === 0
        ? (slideK3.K3_UNKNOWN === -128 && slideK3.K3_DENY === -1 && slideK3.K3_ADMIT === 1)
        : (c.wire === slideK3.K3_DENY || c.wire === slideK3.K3_UNKNOWN || c.wire === slideK3.K3_ADMIT);
      const lythOk = c.wire === 0
        ? (lythK3.K3_UNKNOWN === -128 && lythK3.K3_DENY === -1 && lythK3.K3_ALLOW === 1)
        : (c.wire === lythK3.K3_DENY || c.wire === lythK3.K3_UNKNOWN || c.wire === lythK3.K3_ALLOW);
      if (galValid !== c.expectedValid || galDecoded !== c.expectedInternal || !slideOk || !lythOk) {
        mismatches += 1;
      }
    }

    // 2. Live M08 / M18 / M19 retention envelope check across Galerina + SLIDE + lyth-weaver
    // Lyth worker envelope ceiling: 46,330,112 bytes/request * 2 envelopes (page-rounded to 64 KiB for SLIDE)
    const lythRequestBytes = 42 * 1024 * 1024 + 2 * 10000 * 8 + 1024 * 2048 + 4096 * 8;
    const pageSpan = Math.ceil(lythRequestBytes / 65536) * 65536;
    const twoEnvelopeCeiling = 2 * pageSpan;
    const slideRangeAdmit = slideBounds.checkLinearRange({
      indexType: "i32",
      start: BigInt(pageSpan),
      length: BigInt(pageSpan),
      memoryBytes: BigInt(twoEnvelopeCeiling),
    });
    const slideRangeDeny = slideBounds.checkLinearRange({
      indexType: "i32",
      start: BigInt(twoEnvelopeCeiling),
      length: BigInt(pageSpan),
      memoryBytes: BigInt(twoEnvelopeCeiling),
    });

    const m03Admit = evaluateM03GenerationParityGate(
      { galerinaGen: 1, slideGen: 1, lythGen: 1, maxGen: 1024, ownerIssued: 1, evidenceComplete: 1 },
      wasmExports,
    );
    const m03CeilingDeny = evaluateM03GenerationParityGate(
      { galerinaGen: 1024, slideGen: 1024, lythGen: 1024, maxGen: 1024, ownerIssued: 1, evidenceComplete: 1 },
      wasmExports,
    );
    const m05Admit = evaluateM05SecretCustodyParityGate(
      { tracked: 1, copyBytes: 64, maxCopyBytes: 4096, consumerBounded: 1, evidenceComplete: 1 },
      wasmExports,
    );
    const m05UntrackedDeny = evaluateM05SecretCustodyParityGate(
      { tracked: 0, copyBytes: 64, maxCopyBytes: 4096, consumerBounded: 1, evidenceComplete: 1 },
      wasmExports,
    );
    const m08Admit = evaluateM08HandleRetentionParityGate(
      { retainedHandles: 1, maxRetainedHandles: 2, retainedBytes: pageSpan, maxRetainedBytes: twoEnvelopeCeiling, quarantineCharged: 1, evidenceComplete: 1 },
      wasmExports,
    );
    const m08OverBoundDeny = evaluateM08HandleRetentionParityGate(
      { retainedHandles: 3, maxRetainedHandles: 2, retainedBytes: twoEnvelopeCeiling + pageSpan, maxRetainedBytes: twoEnvelopeCeiling, quarantineCharged: 1, evidenceComplete: 1 },
      wasmExports,
    );

    if (slideRangeAdmit.verdict !== 1 || slideRangeDeny.verdict !== -1) mismatches += 1;
    if (m03Admit !== 1 || m03CeilingDeny !== -1) mismatches += 1;
    if (m05Admit !== 1 || m05UntrackedDeny !== -1) mismatches += 1;
    if (m08Admit !== 1 || m08OverBoundDeny !== -1) mismatches += 1;

    // 3. Live M01-M20 reconciliation. External repositories do not define
    // every local lifecycle predicate; those rows remain UNKNOWN.
    const closure = await import("./behavioural-closure.mjs");
    const local = closure.runBehaviouralClosure();
    const external = await closure.runCrossRepositoryClosure({ slideRoot, lythRoot });
    if (local.k3 !== 1 || external.k3 !== 1) mismatches += 1;

    const modules = closure.loadBehaviouralClosureModules();
    if (modules.k3 !== 1) throw new Error("closure modules refused");
    const lythManifest = await import(pathToFileURL(join(lythRoot, "tools/admission/manifests.ts")).href);
    const encodedLimit = lythManifest.encodeWorkloadResourceCeiling({
      resources: [
        { resourceKind: "bytes", ceiling: 65536 },
        { resourceKind: "steps", ceiling: 8 },
      ],
    });
    if (encodedLimit.outcome !== "OK") throw new Error("Lyth resource ceiling refused");
    const decodedLimit = lythManifest.decodeWorkloadResourceCeiling(encodedLimit.bytes);
    if (decodedLimit.outcome !== "OK") throw new Error("Lyth resource ceiling refused");
    let liveBytes = -1;
    let liveSteps = -1;
    for (const resource of decodedLimit.value.resources) {
      if (resource.resourceKind === "bytes") liveBytes = resource.ceiling;
      if (resource.resourceKind === "steps") liveSteps = resource.ceiling;
    }
    if (liveBytes !== 65536 || liveSteps !== 8) throw new Error("Lyth resource ceiling mismatch");

    const bounded = (value, limit) => value <= limit ? 1 : -1;
    const slideRange = (length, limit) => slideBounds.checkLinearRange({
      indexType: "i32", start: 0n, length: BigInt(length), memoryBytes: BigInt(limit),
    }).verdict;

    // Shared numeric bounds only; no shared ownership or physical erasure.
    const definedSpecs = [
      { id: 5, name: "M05_copy_custody_shared_bound", predicateDefined: 1,
        gal: modules.owner.k3LifeM05Custody(1, 64, liveBytes, 1),
        slide: slideBounds.checkLinearCopy({ indexType: "i32", destination: 0n, source: 0n, length: 64n, memoryBytes: BigInt(liveBytes) }).verdict,
        lyth: bounded(64, liveBytes), expectedParity: 1 },
      { id: 8, name: "M08_retention_shared_bound", predicateDefined: 1,
        gal: modules.owner.k3LifeM08Retention(liveBytes + 1, 1, liveBytes, 1, 1),
        slide: slideRange(liveBytes + 1, liveBytes), lyth: bounded(liveBytes + 1, liveBytes), expectedParity: 1 },
      { id: 18, name: "M18_consumed_handles_shared_bound", predicateDefined: 1,
        gal: modules.owner.k3LifeM18Consumed(9, liveSteps, 1),
        slide: slideRange(9, liveSteps), lyth: bounded(9, liveSteps), expectedParity: 1 },
      { id: 19, name: "M19_quarantine_shared_bound", predicateDefined: 1,
        gal: modules.owner.k3LifeM19Quarantine(liveBytes, liveBytes, 1),
        slide: slideRange(liveBytes, liveBytes), lyth: bounded(liveBytes, liveBytes), expectedParity: 1 },
    ];

    const invariants = [];
    for (let id = 1; id <= 20; id += 1) {
      let spec = null;
      for (let j = 0; j < definedSpecs.length; j += 1) {
        if (definedSpecs[j].id === id) {
          spec = definedSpecs[j];
          break;
        }
      }
      const label = id < 10 ? "M0" + String(id) : "M" + String(id);
      const predicateDefined = spec ? spec.predicateDefined : 0;
      const gal = spec ? spec.gal : 0;
      const slide = spec ? spec.slide : 0;
      const lyth = spec ? spec.lyth : 0;
      const expectedParity = spec ? spec.expectedParity : 0;

      const parityVerdict = evaluateM01ToM20InvariantParityGate(
        {
          invariantId: id,
          galerinaVerdict: gal,
          slideVerdict: slide,
          lythVerdict: lyth,
          predicateDefined,
          evidenceComplete: 1,
        },
        wasmExports,
      );
      const ok = parityVerdict === expectedParity;
      if (!ok) mismatches += 1;
      const localRow = local.lifecycle?.rows[id - 1];
      invariants.push(Object.freeze({
        id,
        code: label,
        localBehaviour: localRow ? localRow.k3 : 0,
        localChecks: localRow ? localRow.checked : 0,
        name: spec ? spec.name : label + "_unassigned_cross_repo_predicate",
        predicateDefined: predicateDefined === 1,
        galerinaVerdict: gal,
        slideVerdict: slide,
        lythVerdict: lyth,
        parityVerdict,
        expectedParity,
        matched: ok,
      }));
    }

    const overallVerdict = evaluateParitySuiteAdmissionGate(
      {
        allVectorsMatched: mismatches === 0 ? 1 : -1,
        slideRepoPresent: 1,
        lythRepoPresent: 1,
        wasmPinVerified,
        upstreamDriftDetected: 0,
        evidenceComplete: 1,
      },
      wasmExports,
    );

    return Object.freeze({
      verdict: overallVerdict,
      wasmPinVerified: true,
      slidePresent: true,
      lythPresent: true,
      slideHead,
      lythHead,
      slideHeadMatchesExpected: slideHead === CROSS_REPO_PARITY_REFS.slide.expectedCommit,
      lythHeadMatchesExpected: lythHead === CROSS_REPO_PARITY_REFS.lythWeaver.expectedCommit,
      k3WireChecked: k3WireCases.length,
      behaviouralClosure: local.k3,
      liveCrossRepositoryChecks: external.checked ?? 0,
      fullLifecycleParity: 0,
      mInvariantsChecked: invariants.length,
      mDefinedCount: definedSpecs.length,
      mHonestUnknownCount: 20 - definedSpecs.length,
      mismatches,
      invariants: Object.freeze(invariants),
    });
  } finally {
    if (!options.wasmExports) {
      scrubWasmMemory(wasmExports);
    }
  }
}
