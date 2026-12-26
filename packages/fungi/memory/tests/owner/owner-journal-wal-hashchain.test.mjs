import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, writeFileSync, existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {
  JOURNAL_GENESIS_HASH,
  WAL_STATE,
  createWalRecord,
  recoverJournalWal,
  inspectJournalRefusal,
  clearJournalRefusal,
  createAccessPort,
  createOwner,
} from "../../host/owner.mjs";

const fungiSource = readFileSync(new URL("../../src/owner-journal.fungi", import.meta.url), "utf8");
const {exports: gate} = await compile(fungiSource, "owner-journal.fungi");
const wasmBytes = readFileSync(new URL("../../wasm/owner_journal.wasm", import.meta.url));

function tempDir() {
  return mkdtempSync(join(tmpdir(), "galerina-wal-hc-"));
}

const reqKeys = "owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const reqGood = [1,1,7,7,1,1,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const validAcl = Object.freeze({
  owner: 1, allocation: 7, generation: 1, op: 0,
  grant: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, effectAuth: 1,
});

function validProfile() {
  return {
    page: 4096,
    cap: 16384,
    applicable: 16384,
    outside: 0,
    slots: 4,
    measured: 1,
    expires: Date.now() + 60000,
  };
}

function refusalRequest(owner, allocation, generation) {
  const data = Object.fromEntries(reqKeys.map((k, i) => [k, reqGood[i]]).filter(([k]) => !k.startsWith("expected")));
  const {chunk, used, ceiling, active, chunks, ...request} = data;
  return {...request, owner, allocation, generation, classToken: 99, bytes: chunk};
}

function buildChain(specs) {
  let prev = JOURNAL_GENESIS_HASH;
  const built = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const r = createWalRecord({
      seq: s.seq ?? i,
      walState: s.walState ?? "COMMITTED",
      prevHash: s.prevHash ?? prev,
      payload: s.payload ?? {op: "debit", idx: i},
    });
    assert.equal(r.ok, true);
    built.push(r);
    prev = r.entryHash;
  }
  return {
    entries: built,
    raw: Buffer.from(built.map(x => x.line).join(""), "utf8"),
    tailHash: prev,
  };
}

test("RD-3979 & RD-3976 zero-import WASM gates enforce strict K3 across all states", () => {
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(wasmBytes)).length, 0);

  // Genesis gate
  assert.equal(gate.journalGenesisGateK3(0, 1), 1);
  assert.equal(gate.journalGenesisGateK3(0, 0), 0);
  assert.equal(gate.journalGenesisGateK3(0, -1), -1);
  assert.equal(gate.journalGenesisGateK3(1, -1), 1);

  // Hash-chain step gate
  assert.equal(gate.journalHashChainStepK3(0, 0, 1, 1, 1, 1), 1);
  assert.equal(gate.journalHashChainStepK3(1, 1, -1, 1, 1, 1), 1);
  // Genesis mismatch -> -1 DENY
  assert.equal(gate.journalHashChainStepK3(0, 0, -1, 1, 1, 1), -1);
  // Missing / uncomputed hash material -> 0 UNKNOWN (never +1)
  assert.equal(gate.journalHashChainStepK3(0, 0, 0, 1, 1, 1), 0);
  assert.equal(gate.journalHashChainStepK3(1, 1, 1, 0, 1, 1), 0);
  assert.equal(gate.journalHashChainStepK3(1, 1, 1, 1, 0, 1), 0);
  assert.equal(gate.journalHashChainStepK3(1, 1, 1, 1, 1, 0), 0);
  // Seq mismatch / negative / reorder / duplicate -> -1 DENY
  assert.equal(gate.journalHashChainStepK3(2, 1, 1, 1, 1, 1), -1);
  assert.equal(gate.journalHashChainStepK3(0, 1, 1, 1, 1, 1), -1);
  assert.equal(gate.journalHashChainStepK3(-1, -1, 1, 1, 1, 1), -1);
  // Hash mismatch dominates 0 (deny dominance)
  assert.equal(gate.journalHashChainStepK3(1, 1, 1, -1, 0, 0), -1);
  assert.equal(gate.journalHashChainStepK3(1, 1, 1, 0, -1, 0), -1);
  assert.equal(gate.journalHashChainStepK3(1, 1, 1, 0, 0, -1), -1);

  // WAL recovery state machine: 1=PENDING, 2=COMMITTED, 3=ABORTED, 4=TORN_TAIL, 5=CORRUPT_FRAME
  assert.equal(gate.journalWalRecoveryEntryK3(2, 0, 1, 1), 1);
  assert.equal(gate.journalWalRecoveryEntryK3(2, 1, 0, 1), 0);
  assert.equal(gate.journalWalRecoveryEntryK3(2, 1, -1, 1), -1);
  assert.equal(gate.journalWalRecoveryEntryK3(1, 1, 1, 1), 0);   // PENDING tail -> 0 UNKNOWN
  assert.equal(gate.journalWalRecoveryEntryK3(1, 0, 1, 1), -1);  // PENDING interior -> -1 DENY
  assert.equal(gate.journalWalRecoveryEntryK3(1, 1, 1, 0), -1);  // PENDING bad framing -> -1
  assert.equal(gate.journalWalRecoveryEntryK3(3, 0, 1, 1), 0);   // ABORTED intact -> 0 skip
  assert.equal(gate.journalWalRecoveryEntryK3(3, 0, 0, 1), -1);  // ABORTED unverified -> -1
  assert.equal(gate.journalWalRecoveryEntryK3(3, 0, -1, 1), -1); // ABORTED bad chain -> -1
  assert.equal(gate.journalWalRecoveryEntryK3(4, 1, 1, 1), -1);  // TORN_TAIL -> -1
  assert.equal(gate.journalWalRecoveryEntryK3(5, 0, 1, 1), -1);  // CORRUPT_FRAME -> -1
  assert.equal(gate.journalWalRecoveryEntryK3(99, 1, 1, 1), -1); // Unknown state -> -1

  // Combine, lockdown, exit
  assert.equal(gate.journalWalRecoveryCombineK3(1, 1, 2), 1);
  assert.equal(gate.journalWalRecoveryCombineK3(1, 0, 3), 1);   // intact ABORTED skipped cleanly
  assert.equal(gate.journalWalRecoveryCombineK3(1, 0, 1), 0);   // PENDING tail withholds overall
  assert.equal(gate.journalWalRecoveryCombineK3(1, -1, 2), -1);
  assert.equal(gate.journalWalRecoveryCombineK3(-1, 1, 2), -1);
  assert.equal(gate.journalWalRecoveryCombineK3(1, 0, 4), -1);
  assert.equal(gate.journalWalRecoveryCombineK3(1, 0, 5), -1);

  assert.equal(gate.journalWalLockdownRequiredK3(4, 0), -1);
  assert.equal(gate.journalWalLockdownRequiredK3(5, 0), -1);
  assert.equal(gate.journalWalLockdownRequiredK3(2, -1), -1);
  assert.equal(gate.journalWalLockdownRequiredK3(1, 0), 0);
  assert.equal(gate.journalWalLockdownRequiredK3(2, 1), 1);

  assert.equal(gate.journalWalRecoveryExitK3(1), 1);
  assert.equal(gate.journalWalRecoveryExitK3(0), -1);
  assert.equal(gate.journalWalRecoveryExitK3(-1), -1);
});

test("RD-3979 & RD-3976 host recovery: valid hash-chained append & replay + intact ABORTED skip", () => {
  const clean = buildChain([
    {walState: "COMMITTED", payload: {op: "reserve", bytes: 4096}},
    {walState: "ABORTED", payload: {op: "reserve", bytes: 8192, aborted: true}},
    {walState: "COMMITTED", payload: {op: "release", bytes: 4096}},
  ]);
  const res = recoverJournalWal(clean.raw, {expectedCount: 3, expectedTail: clean.tailHash});
  assert.equal(res.exit, 1);
  assert.equal(res.evidence, 1);
  assert.equal(res.lockdownRequired, 1);
  assert.equal(res.committedCount, 2);
  assert.equal(res.abortedCount, 1);
  assert.equal(res.pendingTailCount, 0);
  assert.equal(res.tailHash, clean.tailHash);
  assert.equal(res.reason, "OK");
});

test("RD-3979 host recovery: genesis mismatch, interior tamper, reorder, deletion, duplicate seq, and broken prevHash deny (-1) and persist durable refusal", () => {
  const dir = tempDir();
  const nonGenesis = "a".repeat(64);

  // 1. Genesis mismatch
  const badGenesis = createWalRecord({seq: 0, walState: "COMMITTED", prevHash: nonGenesis, payload: {op: "a"}});
  const ledger1 = join(dir, "l1.db");
  const r1 = recoverJournalWal(badGenesis.line, {ledgerFile: ledger1, epoch: 1});
  assert.equal(r1.exit, -1);
  assert.equal(r1.evidence, -1);
  assert.equal(r1.lockdownRequired, -1);
  assert.equal(r1.reason, "GENESIS_MISMATCH");
  assert.equal(r1.refusalPersisted, true);
  assert.equal(existsSync(ledger1 + ".refusal"), true);
  assert.equal(inspectJournalRefusal(ledger1).exit, -1);

  // 2. Interior byte tamper
  const chain3 = buildChain([
    {payload: {op: "a", v: 1}},
    {payload: {op: "b", v: 2}},
    {payload: {op: "c", v: 3}},
  ]);
  const tamperedLine1 = chain3.entries[1].line.replace('"v":2', '"v":9');
  const tamperedRaw = Buffer.from(chain3.entries[0].line + tamperedLine1 + chain3.entries[2].line, "utf8");
  const ledger2 = join(dir, "l2.db");
  const r2 = recoverJournalWal(tamperedRaw, {ledgerFile: ledger2, epoch: 1});
  assert.equal(r2.exit, -1);
  assert.equal(r2.evidence, -1);
  assert.equal(r2.lockdownRequired, -1);
  assert.equal(r2.reason, "ENTRY_HASH_MISMATCH");
  assert.equal(r2.refusalPersisted, true);
  assert.equal(inspectJournalRefusal(ledger2).exit, -1);

  // 3. Reordered entries
  const reorderedRaw = Buffer.from(chain3.entries[0].line + chain3.entries[2].line + chain3.entries[1].line, "utf8");
  const r3 = recoverJournalWal(reorderedRaw);
  assert.equal(r3.exit, -1);
  assert.equal(r3.evidence, -1);
  assert.equal(r3.reason, "SEQ_MISMATCH");

  // 4. Deleted interior entry
  const deletedRaw = Buffer.from(chain3.entries[0].line + chain3.entries[2].line, "utf8");
  const r4 = recoverJournalWal(deletedRaw);
  assert.equal(r4.exit, -1);
  assert.equal(r4.evidence, -1);
  assert.equal(r4.reason, "SEQ_MISMATCH");

  // 5. Duplicate sequence number
  const dupRaw = Buffer.from(chain3.entries[0].line + chain3.entries[1].line + chain3.entries[1].line, "utf8");
  const r5 = recoverJournalWal(dupRaw);
  assert.equal(r5.exit, -1);
  assert.equal(r5.evidence, -1);
  assert.equal(r5.reason, "SEQ_MISMATCH");

  // 6. Broken prevHash link (valid entryHash on seq 1, wrong prevHash)
  const badLink1 = createWalRecord({seq: 1, walState: "COMMITTED", prevHash: nonGenesis, payload: {op: "b"}});
  const r6 = recoverJournalWal(chain3.entries[0].line + badLink1.line);
  assert.equal(r6.exit, -1);
  assert.equal(r6.evidence, -1);
  assert.equal(r6.reason, "PREV_HASH_MISMATCH");

  // 7. Missing/uncomputed hash material -> 0 UNKNOWN (withhold, never +1)
  const uncomputedLine = JSON.stringify({
    schema: "owner-wal-v2", seq: 0, walState: "COMMITTED", prevHash: JOURNAL_GENESIS_HASH, payload: {op: "a"}, entryHash: "",
  }) + "\n";
  const r7 = recoverJournalWal(uncomputedLine);
  assert.equal(r7.exit, -1);
  assert.equal(r7.evidence, 0);
  assert.equal(r7.reason, "HASH_UNVERIFIED");
});

test("RD-3976 host recovery: TORN_TAIL, uncommitted PENDING tail (0 UNKNOWN), and interior PENDING (-1 DENY)", () => {
  const dir = tempDir();
  const chain2 = buildChain([
    {walState: "COMMITTED", payload: {op: "a"}},
    {walState: "COMMITTED", payload: {op: "b"}},
  ]);

  // 1. TORN_TAIL (truncated mid-write tail without trailing newline)
  const torn = chain2.raw.subarray(0, chain2.raw.length - 12);
  const ledgerTorn = join(dir, "torn.db");
  const rt = recoverJournalWal(torn, {ledgerFile: ledgerTorn, epoch: 2});
  assert.equal(rt.exit, -1);
  assert.equal(rt.evidence, -1);
  assert.equal(rt.lockdownRequired, -1);
  assert.equal(rt.reason, "TORN_TAIL");
  assert.equal(rt.refusalPersisted, true);
  assert.equal(inspectJournalRefusal(ledgerTorn).exit, -1);

  // 2. Uncommitted PENDING tail at crash boundary -> 0 UNKNOWN (withheld, never +1, no tamper lockdown)
  const pendingTail = buildChain([
    {walState: "COMMITTED", payload: {op: "a"}},
    {walState: "PENDING", payload: {op: "b", crash: true}},
  ]);
  const ledgerPending = join(dir, "pending.db");
  const rp = recoverJournalWal(pendingTail.raw, {ledgerFile: ledgerPending, epoch: 2});
  assert.equal(rp.exit, -1);
  assert.equal(rp.evidence, 0);
  assert.equal(rp.lockdownRequired, 0);
  assert.equal(rp.committedCount, 1);
  assert.equal(rp.pendingTailCount, 1);
  assert.equal(rp.reason, "PENDING_TAIL_WITHHELD");
  assert.equal(rp.refusalPersisted, false);
  assert.equal(existsSync(ledgerPending + ".refusal"), false);

  // 3. Uncommitted PENDING in interior -> -1 DENY + durable refusal lockdown
  const pendingInterior = buildChain([
    {walState: "PENDING", payload: {op: "a"}},
    {walState: "COMMITTED", payload: {op: "b"}},
  ]);
  const ledgerInt = join(dir, "interior.db");
  const ri = recoverJournalWal(pendingInterior.raw, {ledgerFile: ledgerInt, epoch: 2});
  assert.equal(ri.exit, -1);
  assert.equal(ri.evidence, -1);
  assert.equal(ri.lockdownRequired, -1);
  assert.equal(ri.reason, "INTERIOR_PENDING");
  assert.equal(ri.refusalPersisted, true);
  assert.equal(inspectJournalRefusal(ledgerInt).exit, -1);
});

test("RD-3979 + RD-3976 live owner journal: interior tamper persists durable <ledger>.refusal across restart even after bytes restored", () => {
  const dir = tempDir();
  const ledgerFile = join(dir, "live.db");
  const journalFile = join(dir, "owner-journal.log");

  const port = createAccessPort(ledgerFile, validProfile(), 0);
  const owner = createOwner(journalFile, 1, 7, 1, port);
  // Trigger two valid hash-chained refusal records on the live owner journal
  const d1 = port.decide(owner, refusalRequest(1, 7, 1), validAcl);
  assert.equal(d1.reason, "IDENTITY");
  const d2 = port.decide(owner, refusalRequest(1, 7, 1), validAcl);
  assert.equal(d2.reason, "IDENTITY");
  assert.equal(port.close(), 1);

  const originalBytes = readFileSync(journalFile);
  // Verify the live v1 owner journal passes full RD-3979 + RD-3976 recovery
  const cleanCheck = recoverJournalWal({path: journalFile}, {expectedCount: 2});
  assert.equal(cleanCheck.exit, 1);
  assert.equal(cleanCheck.evidence, 1);
  assert.equal(cleanCheck.committedCount, 2);

  // Tamper an interior byte of entry 1 (same length, breaks entryHash + content hash)
  const tamperedText = originalBytes.toString("utf8").replace('"classToken":99', '"classToken":98');
  assert.notEqual(tamperedText, originalBytes.toString("utf8"));
  writeFileSync(journalFile, tamperedText, "utf8");

  // Reopen detects tamper and persists durable <ledger>.refusal
  const reopened = createAccessPort(ledgerFile, validProfile(), 1);
  assert.equal(reopened.inspect().exit, -1);
  assert.equal(reopened.inspect().memory, -1);
  assert.equal(existsSync(ledgerFile + ".refusal"), true);
  const marker = inspectJournalRefusal(ledgerFile);
  assert.equal(marker.exit, -1);
  assert.equal(marker.markerActive, 1);

  // Even after restoring original journal bytes, restart stays REFUSED until verified clearance
  writeFileSync(journalFile, originalBytes);
  const blockedRestart = createAccessPort(ledgerFile, validProfile(), 1);
  assert.equal(blockedRestart.inspect().exit, -1);
  assert.equal(blockedRestart.inspect().reason, "RESTART_REFUSED");

  // Verified clearance unlocks restart cleanly
  const cleared = clearJournalRefusal(ledgerFile, {
    token: 1,
    expectedDigest: marker.digest,
    reason: "VERIFIED_RESTORE_AFTER_AUDIT",
  });
  assert.equal(cleared.exit, 1);
  const recoveredPort = createAccessPort(ledgerFile, validProfile(), 1);
  assert.equal(recoveredPort.inspect().exit, 1);
  assert.equal(recoveredPort.close(), 1);
});

test("targeted live-compiled WASM mutation tests kill 100% of RD-3976 & RD-3979 bypass mutants", async () => {
  const mutants = [
    {
      name: "genesis mismatch promoted to +1",
      find: "  if seq != 0 { return 1 }\n  match genesisPrevMatch {\n    1 => return 1\n    0 => return 0\n    _ => return -1\n  }",
      replace: "  if seq != 0 { return 1 }\n  match genesisPrevMatch {\n    1 => return 1\n    0 => return 0\n    _ => return 1\n  }",
      check: m => m.journalHashChainStepK3(0, 0, -1, 1, 1, 1) !== -1,
    },
    {
      name: "genesis uncomputed promoted to +1",
      find: "  if seq != 0 { return 1 }\n  match genesisPrevMatch {\n    1 => return 1\n    0 => return 0\n    _ => return -1\n  }",
      replace: "  if seq != 0 { return 1 }\n  match genesisPrevMatch {\n    1 => return 1\n    0 => return 1\n    _ => return -1\n  }",
      check: m => m.journalHashChainStepK3(0, 0, 0, 1, 1, 1) !== 0,
    },
    {
      name: "seq monotonicity bypass",
      find: "  if seq != expectedSeq { return -1 }",
      replace: "  if seq != expectedSeq { return 1 }",
      check: m => m.journalHashChainStepK3(2, 1, 1, 1, 1, 1) !== -1,
    },
    {
      name: "prevHash mismatch bypass",
      find: "  if prevHashMatch == -1 { return -1 }",
      replace: "  if prevHashMatch == -1 { return 1 }",
      check: m => m.journalHashChainStepK3(1, 1, 1, -1, 1, 1) !== -1,
    },
    {
      name: "entryHash mismatch bypass",
      find: "  if entryHashMatch == -1 { return -1 }",
      replace: "  if entryHashMatch == -1 { return 1 }",
      check: m => m.journalHashChainStepK3(1, 1, 1, 1, -1, 1) !== -1,
    },
    {
      name: "missing hashesComplete promoted to +1",
      find: "  if hashesComplete != 1 { return 0 }",
      replace: "  if hashesComplete != 1 { return 1 }",
      check: m => m.journalHashChainStepK3(1, 1, 1, 1, 1, 0) !== 0,
    },
    {
      name: "PENDING tail silently promoted to +1",
      find: "  if isTail != 1 { return -1 }\n  return 0",
      replace: "  if isTail != 1 { return -1 }\n  return 1",
      check: m => m.journalWalRecoveryEntryK3(1, 1, 1, 1) !== 0,
    },
    {
      name: "interior PENDING downgraded to 0 instead of -1",
      find: "  if isTail != 1 { return -1 }\n  return 0",
      replace: "  if isTail != 1 { return 0 }\n  return 0",
      check: m => m.journalWalRecoveryEntryK3(1, 0, 1, 1) !== -1,
    },
    {
      name: "COMMITTED with unverified chain promoted to +1",
      find: "  if chainVerdict != 1 { return 0 }\n  return 1",
      replace: "  if chainVerdict != 1 { return 1 }\n  return 1",
      check: m => m.journalWalRecoveryEntryK3(2, 1, 0, 1) !== 0,
    },
    {
      name: "ABORTED with broken chain skipped as 0 instead of -1",
      find: "  if chainVerdict != 1 { return -1 }\n  return 0",
      replace: "  if chainVerdict != 1 { return 0 }\n  return 0",
      check: m => m.journalWalRecoveryEntryK3(3, 0, -1, 1) !== -1,
    },
    {
      name: "TORN_TAIL downgraded to 0 instead of -1",
      find: "    3 => return journalWalAbortedK3(chainVerdict, framingValid)\n    4 => return -1",
      replace: "    3 => return journalWalAbortedK3(chainVerdict, framingValid)\n    4 => return 0",
      check: m => m.journalWalRecoveryEntryK3(4, 1, 1, 1) !== -1,
    },
    {
      name: "CORRUPT_FRAME downgraded to 0 instead of -1",
      find: "    4 => return -1\n    5 => return -1\n    _ => return -1\n  }\n}\n\n/// RD-3976: Combine",
      replace: "    4 => return -1\n    5 => return 0\n    _ => return -1\n  }\n}\n\n/// RD-3976: Combine",
      check: m => m.journalWalRecoveryEntryK3(5, 0, 1, 1) !== -1,
    },
    {
      name: "combine allows PENDING tail to return +1",
      find: "    1 => return 0\n    2 => return journalSetCombineK3(priorVerdict, entryVerdict)",
      replace: "    1 => return 1\n    2 => return journalSetCombineK3(priorVerdict, entryVerdict)",
      check: m => m.journalWalRecoveryCombineK3(1, 0, 1) !== 0,
    },
    {
      name: "combine masks prior DENY on ABORTED",
      find: "  if priorVerdict == -1 { return -1 }\n  if entryVerdict == -1 { return -1 }\n  match walState",
      replace: "  if priorVerdict == -1 { return 0 }\n  if entryVerdict == -1 { return -1 }\n  match walState",
      check: m => m.journalWalRecoveryCombineK3(-1, 0, 3) !== -1,
    },
    {
      name: "lockdown gate skips lockdown on TORN_TAIL",
      find: "    3 => return journalNormalizeObservedK3(recoveryVerdict)\n    4 => return -1",
      replace: "    3 => return journalNormalizeObservedK3(recoveryVerdict)\n    4 => return 0",
      check: m => m.journalWalLockdownRequiredK3(4, 0) !== -1,
    },
    {
      name: "recovery exit admits UNKNOWN (0) as +1",
      find: "  match recoveryVerdict {\n    1 => return 1\n    0 => return -1\n    _ => return -1\n  }",
      replace: "  match recoveryVerdict {\n    1 => return 1\n    0 => return 1\n    _ => return -1\n  }",
      check: m => m.journalWalRecoveryExitK3(0) !== -1,
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.equal(fungiSource.split(m.find).length, 2, "unique anchor required for mutant: " + m.name);
    const compiled = await compile(fungiSource.replace(m.find, m.replace), "wal-mutant.fungi");
    assert.equal(m.check(compiled.exports), true, "mutant survived: " + m.name);
    killed++;
  }
  console.log(JSON.stringify({killed, total: mutants.length}));
  assert.equal(killed, mutants.length);
});

async function importPatchedOwner(transform) {
  const url = new URL("../../host/owner.mjs", import.meta.url);
  const raw = readFileSync(url, "utf8").replaceAll("import.meta.url", JSON.stringify(url.href));
  const edited = transform(raw);
  return import("data:text/javascript;base64," + Buffer.from(edited, "utf8").toString("base64"));
}

test("targeted host mutation tests kill 100% of RD-3976 & RD-3979 owner.mjs host bypasses", async () => {
  const chain2 = buildChain([
    {walState: "COMMITTED", payload: {op: "a", v: 1}},
    {walState: "COMMITTED", payload: {op: "b", v: 2}},
  ]);
  const torn = chain2.raw.subarray(0, chain2.raw.length - 10);
  const tampered = Buffer.from(chain2.entries[0].line + chain2.entries[1].line.replace('"v":2', '"v":8'), "utf8");
  const dir = tempDir();

  const hostMutants = [
    {
      name: "host bypasses TORN_TAIL trailing-newline check",
      transform: raw => raw.replace('if(!text.endsWith("\\n")){', 'if(false){'),
      verify: mod => mod.recoverJournalWal(torn).reason !== "TORN_TAIL",
    },
    {
      name: "host forces entryHashMatch to 1",
      transform: raw => raw.replace(
        'const entryHashMatch=hashesComplete===0?0:(hashesComplete===-1?-1:sameSha256Hex(classified.computedHash,classified.recordedHash));',
        'const entryHashMatch=1;'
      ),
      verify: mod => mod.recoverJournalWal(tampered).exit !== -1,
    },
    {
      name: "host skips durable refusal persistence on lockdownRequired === -1",
      transform: raw => raw.replace(
        'if(res.lockdownRequired===-1&&typeof options?.ledgerFile==="string"',
        'if(false&&typeof options?.ledgerFile==="string"'
      ),
      verify: mod => {
        const l = join(dir, "m-no-refusal.db");
        const r = mod.recoverJournalWal(tampered, {ledgerFile: l, epoch: 1});
        return r.refusalPersisted !== true || !existsSync(l + ".refusal");
      },
    },
    {
      name: "host skips startup writeRefusalMarker on openJournals === -1",
      transform: raw => raw.replace(
        'if(openJournals===-1)writeRefusalMarker(file,4,-1,head.epoch,"JOURNAL_WAL_TAMPER",1,"");',
        'if(false)writeRefusalMarker(file,4,-1,head.epoch,"JOURNAL_WAL_TAMPER",1,"");'
      ),
      verify: mod => {
        const d = tempDir();
        const lf = join(d, "live-m.db");
        const jf = join(d, "live-m.log");
        const p = mod.createAccessPort(lf, validProfile(), 0);
        const o = mod.createOwner(jf, 1, 7, 1, p);
        p.decide(o, refusalRequest(1, 7, 1), validAcl);
        p.close();
        const orig = readFileSync(jf, "utf8");
        writeFileSync(jf, orig.replace('"classToken":99', '"classToken":98'), "utf8");
        mod.createAccessPort(lf, validProfile(), 1);
        return !existsSync(lf + ".refusal");
      },
    },
  ];

  let killed = 0;
  for (const hm of hostMutants) {
    const mod = await importPatchedOwner(hm.transform);
    assert.equal(hm.verify(mod), true, "host mutant survived: " + hm.name);
    killed++;
  }
  console.log(JSON.stringify({hostKilled: killed, hostTotal: hostMutants.length}));
  assert.equal(killed, hostMutants.length);
});
