import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildLeakAuditVerdict } from "../../wasm/leak-audit-verdict.mjs";
import { buildAll as buildSentinelWasm } from "../../../core/sentinel-memory/wasm/build-wasm.mjs";

function loadZeroImportWasm(url) {
  const bytes = readFileSync(url);
  const mod = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  return { bytes, exports: new WebAssembly.Instance(mod).exports };
}

test("leak_audit_verdict.wasm rebuilds byte-identically with zero imports", async () => {
  const built = await buildLeakAuditVerdict();
  const pinned = readFileSync(new URL("../../wasm/leak_audit_verdict.wasm", import.meta.url));
  assert.deepEqual(built, pinned);
  const mod = new WebAssembly.Module(built);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
});

test("leak_audit_verdict deterministic integer Theil-Sen and K3 verdicts", () => {
  const { exports: w } = loadZeroImportWasm(new URL("../../wasm/leak_audit_verdict.wasm", import.meta.url));
  const base = 1024;
  const view = new BigInt64Array(w.memory.buffer, base, 64);

  // Noise band ceiling: 3 * maxCleanAbsSlope + 4096
  assert.equal(w.bandCeilingI64(0n), 4096n);
  assert.equal(w.bandCeilingI64(1000n), 7096n);
  assert.equal(w.bandCeilingI64(-1n), -1n);
  assert.equal(w.bandCeilingI64(1000000000001n), -1n);

  // Clean flat series with one late-GC outlier spike (Theil-Sen shrugs off outlier)
  const cleanWithOutlier = [100000n, 100000n, 100000n, 500000n, 100000n, 100000n, 100000n, 100000n];
  for (let i = 0; i < cleanWithOutlier.length; i++) view[i] = cleanWithOutlier[i];
  assert.equal(w.theilSenChannelK3(base, cleanWithOutlier.length, 4096n), 1);

  // Linear leak (+8192 bytes/iter > 4096 ceiling) -> -1 DENY
  for (let i = 0; i < 8; i++) view[i] = 100000n + BigInt(i) * 8192n;
  assert.equal(w.theilSenChannelK3(base, 8, 4096n), -1);

  // Exact boundary: slope == ceiling (4096 bytes/iter <= 4096 ceiling) -> +1 ALLOW
  for (let i = 0; i < 8; i++) view[i] = 100000n + BigInt(i) * 4096n;
  assert.equal(w.theilSenChannelK3(base, 8, 4096n), 1);

  // Just over boundary: slope == 4097 bytes/iter > 4096 ceiling -> -1 DENY
  for (let i = 0; i < 8; i++) view[i] = 100000n + BigInt(i) * 4097n;
  assert.equal(w.theilSenChannelK3(base, 8, 4096n), -1);

  // Fail-closed UNKNOWN (0) on insufficient samples, out-of-range len, negative ceiling, misaligned base
  assert.equal(w.theilSenChannelK3(base, 1, 4096n), 0);
  assert.equal(w.theilSenChannelK3(base, 0, 4096n), 0);
  assert.equal(w.theilSenChannelK3(base, 257, 4096n), 0);
  assert.equal(w.theilSenChannelK3(base, 8, -1n), 0);
  assert.equal(w.theilSenChannelK3(1028, 8, 4096n), 0); // 4-byte aligned, not 8-byte aligned

  // Multi-channel K3 combination: DENY dominates UNKNOWN dominates ALLOW
  assert.equal(w.leakAuditVerdictK3(1, 1, 1), 1);
  assert.equal(w.leakAuditVerdictK3(-1, 1, 1), -1);
  assert.equal(w.leakAuditVerdictK3(1, -1, 0), -1);
  assert.equal(w.leakAuditVerdictK3(1, 0, 1), 0);
  assert.equal(w.leakAuditVerdictK3(0, 0, 0), 0);
});

test("freelist_scan.wasm deterministic contiguous-run scan and fail-closed bounds", async () => {
  await buildSentinelWasm({ write: false });
  const { exports: w } = loadZeroImportWasm(new URL("../../../core/sentinel-memory/wasm/freelist_scan.wasm", import.meta.url));
  const base = 1024;
  const view = new Int32Array(w.memory.buffer, base, 32);

  // Fragmented free list: [0, 2, 3, 5, 6, 7]
  const free = [0, 2, 3, 5, 6, 7];
  for (let i = 0; i < free.length; i++) view[i] = free[i];
  assert.equal(w.findContiguousRun(base, free.length, 1), 0);
  assert.equal(w.findContiguousRun(base, free.length, 2), 2);
  assert.equal(w.findContiguousRun(base, free.length, 3), 5);
  assert.equal(w.findContiguousRun(base, free.length, 4), -1);

  // Fail-closed on invalid need, len, misaligned base, or negative/corrupt block id
  assert.equal(w.findContiguousRun(base, free.length, 0), -1);
  assert.equal(w.findContiguousRun(base, free.length, -1), -1);
  assert.equal(w.findContiguousRun(1025, free.length, 2), -1);
  view[0] = -5;
  assert.equal(w.findContiguousRun(base, free.length, 1), -1);
});
