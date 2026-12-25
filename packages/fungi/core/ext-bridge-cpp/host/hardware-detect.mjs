/**
 * hardware-detect.mjs — honest CPU & GPU capability detection backed by
 * zero-import .fungi WASM (ext_bridge_cpp_hardware_policy) and @galerina/core-helpers.
 */
import { spawnSync } from "node:child_process";
import { arch, cpus } from "node:os";
import {
  hardwarePolicy,
  b,
  trimJsWhitespace,
  classifyCpuArchCode,
  parseDecimalPrefixStatusK3,
} from "./_k3.mjs";

export function detectCpu() {
  const a = arch();
  const list = cpus();
  const model = list[0]?.model ?? "unknown";
  const archCode = classifyCpuArchCode(a);
  let kernelFamily;
  let simd;
  if (archCode === 1) {
    kernelFamily = "tl2";
    simd = "avx2-assumed";
  } else if (archCode === 2) {
    kernelFamily = "tl1";
    simd = "neon-assumed";
  } else {
    kernelFamily = "scalar";
    simd = "none";
  }
  return { arch: a, cores: list.length, model, kernelFamily, simd };
}

export function detectGpu() {
  // Probe via nvidia-smi. Absent / non-NVIDIA machines return { available: false, cudaKernelReady: false }.
  try {
    const r = spawnSync(
      "nvidia-smi",
      ["--query-gpu=name,memory.total,driver_version", "--format=csv,noheader,nounits"],
      { encoding: "utf-8", timeout: 5000 },
    );
    const trimmedStdout = typeof r.stdout === "string" ? trimJsWhitespace(r.stdout) : "";
    const statusCode = typeof r.status === "number" ? r.status : -1;
    if (hardwarePolicy.nvidiaSmiStatusVerdictK3(statusCode, b(trimmedStdout.length > 0)) !== 1) {
      return { available: false, cudaKernelReady: false };
    }
    const first = trimmedStdout.split("\n")[0];
    const parts = first.split(",").map((s) => trimJsWhitespace(s));
    const name = parts[0];
    const memField = parts[1];
    const hasMemField = b(Boolean(memField));
    const memPrefixK3 = hasMemField === 1 ? parseDecimalPrefixStatusK3(memField) : -1;
    const includeMem = hardwarePolicy.includeMemoryMiBK3(hasMemField, memPrefixK3) === 1;
    const memoryMiB = includeMem ? parseInt(memField, 10) : undefined;
    const driver = parts[2];
    const out = { available: true };
    if (hardwarePolicy.includeOptionalFieldK3(b(name !== undefined)) === 1) {
      out.name = name;
    }
    if (includeMem && memoryMiB !== undefined && !Number.isNaN(memoryMiB)) {
      out.memoryMiB = memoryMiB;
    }
    if (hardwarePolicy.includeOptionalFieldK3(b(driver !== undefined)) === 1) {
      out.driver = driver;
    }
    // CUDA kernel is a documented seam (native/README.md). GPU present != kernel built.
    out.cudaKernelReady = false;
    return out;
  } catch {
    return { available: false, cudaKernelReady: false };
  }
}
