import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../core/tensor-plugin/wasm/build.mjs";
import {checkLinearRange} from "../../../../../SLIDE/src/linear-memory-bounds.mjs";
import {runIsolatedRope} from "../../../../../lyth-weaver/tools/capability/isolated-rope.ts";

// Logical envelope used by the Lyth lab. It is not a physical memory measurement.
const requestBytes = 42 * 1024 * 1024 + 2 * 10_000 * 8 + 1024 * 2048 + 4096 * 8;
// SLIDE requires whole 64 KiB pages. Round the comparison envelope upward.
const span = Math.ceil(requestBytes / 65536) * 65536;
const ceiling = 2 * span;
const worker = new URL("../../../../../lyth-weaver/tools/capability/kat-strand-worker.mjs", import.meta.url);

test("Lyth cancellation retains logical capacity until worker settlement", {timeout: 20000}, async () => {
  const source = readFileSync(new URL("../../core/memory-envelope/src/request-memory.fungi", import.meta.url), "utf8");
  const {exports: gate} = await compile(source, "request-memory.fungi");
  for (let held = 0; held <= 2; held++) {
    const expected = held < 2 ? 1 : -1;
    assert.equal(gate.requestMemoryK3(ceiling, held * span, span, 0, 0, 0, 1, 1), expected);
    assert.equal(checkLinearRange({indexType: "i32", start: BigInt(held * span),
      length: BigInt(span), memoryBytes: BigInt(ceiling)}).verdict, expected);
  }
  const controller = new AbortController();
  const first = runIsolatedRope("cross-a", 1, [[1]], worker, "delayed", 1000, 3000, controller.signal);
  const second = runIsolatedRope("cross-b", 1, [[2]], worker, "delayed", 1000, 3000, controller.signal);
  const full = await runIsolatedRope("cross-full", 1, [[3]], worker, "digestChunk");
  assert.equal(full.cleanup, "NOT_STARTED");
  assert.equal(full.verdict, "refused");
  await new Promise(resolve => setTimeout(resolve, 100));
  controller.abort();
  const closing = await runIsolatedRope("cross-closing", 1, [[4]], worker, "digestChunk");
  assert.equal(closing.verdict, "refused");
  for (const result of await Promise.all([first, second])) {
    assert.equal(result.verdict, "refused");
    assert.equal(result.exit, -1);
    assert.equal(result.authorityReleased, false);
    assert.equal(result.cleanup, "EXIT_CONFIRMED");
  }
  const after = await runIsolatedRope("cross-after", 1, [[5]], worker, "digestChunk", 1000, 3000);
  assert.equal(after.verdict, "merged");
  assert.equal(after.cleanup, "EXIT_CONFIRMED");
  assert.equal(after.authorityReleased, false);
});
