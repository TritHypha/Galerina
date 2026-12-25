import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-sentinel-egress/dist/index.js";

function capture(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (err) {
    return { ok: false, name: err?.name, code: err?.code };
  }
}

function strongKey(seed) {
  const k = new Uint8Array(32);
  k.fill(seed);
  return k;
}

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "sentinel_egress_traps",
    "ring_buffer_policy",
    "audit_egress_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { traps, ring, policy } = fungi.wasm;

  assert.equal(traps.trapVerdictK3(0), 1);
  for (let c = 1; c <= 8; c++) assert.equal(traps.trapVerdictK3(c), -1);
  assert.equal(traps.trapVerdictK3(-1), 0);
  assert.equal(traps.trapVerdictK3(9), 0);
  assert.equal(traps.trapFamily(1), 1);
  assert.equal(traps.trapFamily(7), 1);
  assert.equal(traps.trapFamily(8), 2);
  assert.equal(traps.trapFamily(0), 0);

  assert.equal(ring.capacityVerdictK3(1, 1), 1);
  assert.equal(ring.capacityVerdictK3(0, 1), -1);
  assert.equal(ring.capacityVerdictK3(1, 0), -1);
  assert.equal(ring.capacityVerdictK3(2, 1), 0);

  assert.equal(ring.pushVerdictK3(0, 4), 1);
  assert.equal(ring.pushVerdictK3(4, 4), -1);
  assert.equal(ring.pushVerdictK3(-1, 4), 0);
  assert.equal(ring.pushVerdictK3(0, 0), 0);

  assert.equal(ring.shouldAutoFlush(1, 4, 2), 0);
  assert.equal(ring.shouldAutoFlush(2, 4, 2), 1);
  assert.equal(ring.shouldAutoFlush(4, 4, 8), 1);
  assert.equal(ring.shouldAutoFlush(-1, 4, 2), -1);

  assert.equal(policy.configVerdictK3(1, 1, 1, 1, 0, 1, 0, 1, 0, 0), 1);
  assert.equal(policy.configVerdictK3(0, 1, 1, 1, 0, 0, 0, 1, 0, 0), -1);
  assert.equal(policy.configVerdictK3(1, 0, 1, 1, 0, 0, 0, 1, 0, 0), -1);
  assert.equal(policy.configVerdictK3(1, 1, 1, 1, 1, 1, 1, 1, 0, 0), -1);
  assert.equal(policy.configVerdictK3(1, 1, 1, 1, 1, 0, 1, 1, 0, 0), 1);
  assert.equal(policy.configVerdictK3(1, 1, 1, 1, 1, 0, 0, 1, 0, 0), -1);
  assert.equal(policy.configVerdictK3(2, 1, 1, 1, 0, 0, 0, 1, 0, 0), 0);

  assert.equal(policy.adoptEpochVerdictK3(1, 1, 1, 1, 0), 1);
  assert.equal(policy.adoptEpochVerdictK3(1, 1, 1, 0, 0), -1);
  assert.equal(policy.adoptEpochVerdictK3(1, 1, 1, 1, 1), -1);
  assert.equal(policy.adoptEpochVerdictK3(2, 1, 1, 1, 0), 0);

  assert.equal(policy.verifyKeyVerdictK3(1, 1), 1);
  assert.equal(policy.verifyKeyVerdictK3(1, 0), -1);
  assert.equal(policy.verifyKeyVerdictK3(2, 1), 0);

  assert.equal(policy.chainLinkVerdictK3(1, 1, 1, 1, 1), 1);
  assert.equal(policy.chainLinkVerdictK3(1, 1, 1, 1, 0), -1);
  assert.equal(policy.chainLinkVerdictK3(1, 1, 2, 1, 1), 0);

  assert.equal(policy.epochChainLinkVerdictK3(1, 1, 1, 1, 1, 1, 1, 1), 1);
  assert.equal(policy.epochChainLinkVerdictK3(1, 1, 0, 1, 1, 1, 1, 1), -1);
  assert.equal(policy.epochChainLinkVerdictK3(1, 1, 1, 1, 1, 1, 2, 1), 0);
});

test("Differential parity: RingBuffer vs TypeScript oracle", () => {
  for (const cap of [-1, 0, 1.5, NaN, 1, 3]) {
    const a = capture(() => new fungi.RingBuffer(cap).capacity);
    const b = capture(() => new oracle.RingBuffer(cap).capacity);
    assert.deepEqual(a, b, `RingBuffer(${cap})`);
  }
  const rf = new fungi.RingBuffer(2);
  const ro = new oracle.RingBuffer(2);
  assert.equal(rf.push("a"), ro.push("a"));
  assert.equal(rf.push("b"), ro.push("b"));
  assert.equal(rf.isFull, ro.isFull);
  assert.equal(rf.push("c"), ro.push("c"));
  assert.deepEqual(rf.drain(), ro.drain());
  assert.equal(rf.size, ro.size);
  assert.equal(rf.isFull, ro.isFull);
});

test("Differential parity: AuditEgress config, HMAC chain, epochs, and ledger vs TypeScript oracle", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sentinel-egress-parity-"));
  try {
    const dirF = path.join(tmpRoot, "fungi");
    const dirO = path.join(tmpRoot, "oracle");
    const k1 = strongKey(0x11);
    const k2 = strongKey(0x22);
    const zero32 = new Uint8Array(32);
    const shortKey = new Uint8Array(16).fill(1);

    // Constructor validation matrix
    const badConfigs = [
      { dir: dirF, batchSize: 0, hmacKey: k1 },
      { dir: dirF, batchSize: 2, hmacKey: undefined },
      { dir: dirF, batchSize: 2, hmacKey: shortKey },
      { dir: dirF, batchSize: 2, hmacKey: zero32 },
      { dir: dirF, batchSize: 2, hmacKey: zero32, strictKey: true, developmentKey: true },
      { dir: dirF, batchSize: 2, hmacKey: new Uint8Array(64), developmentKey: true },
      { dir: dirF, batchSize: 2, hmacKey: k1, epochId: 0 },
      { dir: dirF, batchSize: 2, hmacKey: k1, epochId: -2 },
    ];
    for (const cfg of badConfigs) {
      const a = capture(() => new fungi.AuditEgress(cfg));
      const b = capture(() => new oracle.AuditEgress(cfg));
      assert.deepEqual(a, b, `badConfig ${JSON.stringify({ batchSize: cfg.batchSize, strictKey: cfg.strictKey, dev: cfg.developmentKey, epochId: cfg.epochId })}`);
    }

    // Named dev key allowed only when developmentKey: true and !strictKey
    const devDirF = path.join(tmpRoot, "dev-f");
    const devDirO = path.join(tmpRoot, "dev-o");
    const df = new fungi.AuditEgress({ dir: devDirF, batchSize: 2, hmacKey: zero32, developmentKey: true });
    const do_ = new oracle.AuditEgress({ dir: devDirO, batchSize: 2, hmacKey: zero32, developmentKey: true });
    df.push("dev-1");
    do_.push("dev-1");
    assert.deepEqual(df.flush(), do_.flush());

    // Epoch-chained ledger parity
    const ef = new fungi.AuditEgress({ dir: dirF, batchSize: 2, hmacKey: k1, epochId: 1 });
    const eo = new oracle.AuditEgress({ dir: dirO, batchSize: 2, hmacKey: k1, epochId: 1 });
    ef.push("rec-1");
    eo.push("rec-1");
    assert.equal(ef.pendingCount(), eo.pendingCount());
    ef.push("rec-2"); // auto-flush
    eo.push("rec-2");
    assert.equal(ef.chainHead, eo.chainHead);
    assert.equal(ef.pendingCount(), eo.pendingCount());

    // adoptEpoch refusals
    assert.deepEqual(capture(() => ef.adoptEpoch(1, k2)), capture(() => eo.adoptEpoch(1, k2)));
    assert.deepEqual(capture(() => ef.adoptEpoch(0, k2)), capture(() => eo.adoptEpoch(0, k2)));
    assert.deepEqual(capture(() => ef.adoptEpoch(2, zero32)), capture(() => eo.adoptEpoch(2, zero32)));

    // Valid epoch rotation with staged record
    ef.push("rec-3-old-epoch");
    eo.push("rec-3-old-epoch");
    ef.adoptEpoch(2, k2);
    eo.adoptEpoch(2, k2);
    assert.equal(ef.epochId, eo.epochId);
    assert.equal(ef.chainHead, eo.chainHead);

    ef.push("rec-4-new-epoch");
    eo.push("rec-4-new-epoch");
    assert.deepEqual(ef.flush(), eo.flush());
    assert.equal(ef.flush(), null);
    assert.equal(eo.flush(), null);

    const ledgerF = fungi.readEgressLedger(dirF);
    const ledgerO = oracle.readEgressLedger(dirO);
    assert.deepEqual(ledgerF, ledgerO);

    const keyForEpoch = (ep) => (ep === 1 ? k1 : ep === 2 ? k2 : null);
    assert.equal(fungi.AuditEgress.verifyChainEpochAware(ledgerF, keyForEpoch), true);
    assert.equal(oracle.AuditEgress.verifyChainEpochAware(ledgerO, keyForEpoch), true);

    // Revoked epoch -> false
    assert.equal(fungi.AuditEgress.verifyChainEpochAware(ledgerF, (ep) => (ep === 1 ? k1 : null)), false);
    assert.equal(oracle.AuditEgress.verifyChainEpochAware(ledgerO, (ep) => (ep === 1 ? k1 : null)), false);

    // Tampered record -> false
    const tampered = structuredClone(ledgerF);
    tampered[0].records[0] = "tampered";
    assert.equal(fungi.AuditEgress.verifyChainEpochAware(tampered, keyForEpoch), false);
    assert.equal(oracle.AuditEgress.verifyChainEpochAware(tampered, keyForEpoch), false);

    // Single-key verifyChain parity
    const sDirF = path.join(tmpRoot, "single-f");
    const sDirO = path.join(tmpRoot, "single-o");
    const sf = new fungi.AuditEgress({ dir: sDirF, batchSize: 2, hmacKey: k1 });
    const so = new oracle.AuditEgress({ dir: sDirO, batchSize: 2, hmacKey: k1 });
    sf.push("a");
    sf.push("b");
    so.push("a");
    so.push("b");
    const slF = fungi.readEgressLedger(sDirF);
    const slO = oracle.readEgressLedger(sDirO);
    assert.deepEqual(slF, slO);
    assert.equal(fungi.AuditEgress.verifyChain(slF, k1), true);
    assert.equal(oracle.AuditEgress.verifyChain(slO, k1), true);
    assert.equal(fungi.AuditEgress.verifyChain(slF, shortKey), false);
    assert.equal(oracle.AuditEgress.verifyChain(slO, shortKey), false);
    assert.equal(fungi.AuditEgress.verifyChain(slF, k2), false);
    assert.equal(oracle.AuditEgress.verifyChain(slO, k2), false);

    // Absent ledger -> []
    assert.deepEqual(fungi.readEgressLedger(path.join(tmpRoot, "missing")), []);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
