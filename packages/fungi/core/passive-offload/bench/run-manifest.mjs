// Pure helpers for immutable benchmark runs. No hardware I/O.

export function gpuProbeFromSmi({ available, slowdownTempC }) {
  if (available !== true) {
    return { gpuPresent: 0, slowdownTempC: 0, refusal: "nvidia-smi-unavailable" };
  }
  if (!Number.isInteger(slowdownTempC) || slowdownTempC < 40 || slowdownTempC > 115) {
    return { gpuPresent: 0, slowdownTempC: 0, refusal: "slowdown-temp-absent" };
  }
  return { gpuPresent: 1, slowdownTempC, refusal: null };
}

export function runDirectoryName(isoTimestamp, runId) {
  if (typeof isoTimestamp !== "string" || typeof runId !== "string") {
    throw new Error("run directory inputs must be strings");
  }
  const stamp = isoTimestamp.replace(/[:.]/g, "-");
  if (!/^[0-9T-]+Z$/.test(stamp)) {
    throw new Error("run timestamp is not canonical UTC");
  }
  if (!/^[0-9a-f]{8}$/.test(runId)) {
    throw new Error("run id must be 8 lowercase hex characters");
  }
  return `${stamp}-${runId}`;
}

// Authority is a consequence of a full exact compare, not of a sample that
// happened to return a verdict. Diagnostic and partial records stay at 0.
export function authoritativeAllow(verdict, authorityMode, comparedCount, totalCount) {
  if (verdict !== 1) return 0;
  if (authorityMode !== 1) return 0;
  if (!Number.isInteger(comparedCount) || !Number.isInteger(totalCount)) return 0;
  if (comparedCount < 1 || comparedCount !== totalCount) return 0;
  return 1;
}
