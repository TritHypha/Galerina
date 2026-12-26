import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {
  clearJournalRefusal,
  createAccessPort,
  createOwner,
  inspectJournalRefusal,
  verifyJournal,
} from "../../host/owner.mjs";

const keys = "owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good = [1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const validAcl = Object.freeze({
  owner: 1, allocation: 4, generation: 2, op: 0,
  grant: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, effectAuth: 1,
});

function makeDir() {
  return mkdtempSync(join(tmpdir(), "owner-journal-hardening-"));
}

function makeProfile() {
  return {
    page: 4096, cap: 8192, applicable: 8192, outside: 0,
    slots: 2, measured: 1, expires: Date.now() + 30000,
  };
}

function makeRequest(changes = {}) {
  const data = Object.fromEntries(keys.map((k, i) => [k, good[i]]).filter(([k]) => !k.startsWith("expected")));
  const {chunk, used, ceiling, active, chunks, ...request} = data;
  return {...request, bytes: chunk, ...changes};
}

async function importPatchedOwner(transform) {
  const url = new URL("../../host/owner.mjs", import.meta.url);
  const raw = readFileSync(url, "utf8").replaceAll("import.meta.url", JSON.stringify(url.href));
  const edited = transform(raw);
  return import("data:text/javascript;base64," + Buffer.from(edited, "utf8").toString("base64"));
}

const journalWasmBytes = readFileSync(new URL("../../wasm/owner_journal.wasm", import.meta.url));
const journalGate = new WebAssembly.Instance(new WebAssembly.Module(journalWasmBytes)).exports;

test("owner_journal.wasm lifecycle, lockdown, restart, and recovery gates enforce strict K3", () => {
  // Stage outcome & fail-closed exit across all 7 stages + invalid stages
  for (const stage of [1, 2, 3, 4, 5, 6, 7]) {
    assert.equal(journalGate.journalStageOutcomeK3(stage, 1), 1);
    assert.equal(journalGate.journalStageOutcomeK3(stage, 0), 0);
    assert.equal(journalGate.journalStageOutcomeK3(stage, -1), -1);
    assert.equal(journalGate.journalStageOutcomeK3(stage, 2), 0);
    assert.equal(journalGate.journalStageOutcomeK3(stage, -128), 0);
    assert.equal(journalGate.journalStageExitK3(stage, 1), 1);
    assert.equal(journalGate.journalStageExitK3(stage, 0), -1);
    assert.equal(journalGate.journalStageExitK3(stage, -1), -1);
    assert.equal(journalGate.journalRefusalGateK3(stage, 1), 1);
    assert.equal(journalGate.journalRefusalGateK3(stage, 0), -1);
    assert.equal(journalGate.journalRefusalGateK3(stage, -1), -1);
  }
  for (const badStage of [-1, 0, 8, 99]) {
    assert.equal(journalGate.journalStageOutcomeK3(badStage, 1), -1);
    assert.equal(journalGate.journalStageExitK3(badStage, 1), -1);
    assert.equal(journalGate.journalRefusalGateK3(badStage, 1), -1);
  }

  // Lockdown gate: only (1, 1) avoids lockdown
  assert.equal(journalGate.journalLockdownGateK3(1, 1), 1);
  for (const [p, v] of [[0, 1], [-1, 1], [1, 0], [1, -1], [0, 0], [-1, -1]]) {
    assert.equal(journalGate.journalLockdownGateK3(p, v), -1, JSON.stringify([p, v]));
  }

  // Refusal persistence K3 never upgrades a failure to +1
  for (const prior of [-1, 0, 1]) {
    for (const p of [-1, 0, 1]) {
      for (const v of [-1, 0, 1]) {
        assert.notEqual(journalGate.journalRefusalPersistenceK3(prior, p, v), 1);
      }
    }
  }
  assert.equal(journalGate.journalRefusalPersistenceK3(0, 1, 1), 0);
  assert.equal(journalGate.journalRefusalPersistenceK3(-1, 1, 1), -1);
  assert.equal(journalGate.journalRefusalPersistenceK3(0, 0, 0), 0);
  assert.equal(journalGate.journalRefusalPersistenceK3(0, -1, 0), -1);

  // Restart gate & exit
  assert.equal(journalGate.journalRestartGateK3(0, 1, 1, 0, 1, 0), 1);
  assert.equal(journalGate.journalRestartExitK3(1), 1);
  assert.equal(journalGate.journalRestartGateK3(1, 1, 1, 1, -1, 0), -1);
  assert.equal(journalGate.journalRestartExitK3(-1), -1);
  assert.equal(journalGate.journalRestartGateK3(1, 1, 1, 1, -1, 1), 1);
  assert.equal(journalGate.journalRestartGateK3(1, 1, 1, 0, -1, 0), 1);
  assert.equal(journalGate.journalRestartGateK3(1, 0, 0, 1, 0, 0), 0);
  assert.equal(journalGate.journalRestartExitK3(0), -1);
  assert.equal(journalGate.journalRestartGateK3(1, 1, -1, 1, -1, 0), -1);
  assert.equal(journalGate.journalRestartGateK3(-1, 0, 0, 0, -1, 0), -1);

  // Recovery clear gate
  assert.equal(journalGate.journalRecoveryClearK3(1, 1, 1, 1, 1), 1);
  assert.equal(journalGate.journalRecoveryClearK3(1, 1, 0, 1, 1), -1);
  assert.equal(journalGate.journalRecoveryClearK3(1, 1, 1, -1, 1), -1);
  assert.equal(journalGate.journalRecoveryClearK3(1, 1, 1, 1, 0), 0);
  assert.equal(journalGate.journalRecoveryClearK3(-1, 1, 1, 1, 1), -1);
  assert.equal(journalGate.journalRecoveryClearK3(1, 0, 1, 1, 1), -1);
});

test("fault injection: CREATE failure (missing dir and bound fstat failure) returns explicit fail-closed outcomes and blocks restart", async () => {
  // 1. Missing directory creation failure returns explicit CREATE outcome without throwing
  const dir1 = makeDir();
  const ledger1 = join(dir1, "ledger");
  const port1 = createAccessPort(ledger1, makeProfile(), 0);
  const missing = createOwner(join(dir1, "no-such-dir", "journal"), 1, 4, 2, port1);
  assert.equal(missing.handle().exit, -1);
  assert.equal(missing.lastJournalOutcome().stage, "CREATE");
  assert.equal(missing.lastJournalOutcome().exit, -1);
  assert.equal(missing.lastJournalOutcome().evidence, 0);
  port1.close();

  // 2. Bound journal CREATE failure (fstatSync fault inside connectJournal) persists refusal & blocks restart
  const api = await importPatchedOwner((src) => {
    const target = "const fdStat=observeHostIO(()=>fstatSync(fd,{bigint:true}));";
    assert.equal(src.split(target).length, 2);
    return src.replace(target, 'const fdStat=observeHostIO(()=>{throw Error("injected create fstat failure");});');
  });
  const dir2 = makeDir();
  const ledger2 = join(dir2, "ledger");
  const port2 = api.createAccessPort(ledger2, makeProfile(), 0);
  const owner2 = api.createOwner(join(dir2, "journal"), 1, 4, 2, port2);
  const outcome = port2.lastJournalOutcome();
  assert.equal(outcome.stage, "CREATE");
  assert.equal(outcome.exit, -1);
  assert.equal(outcome.evidence, 0);
  assert.equal(outcome.refusalPersisted, true);
  assert.equal(outcome.lockdown, false);
  assert.equal(existsSync(ledger2 + ".refusal"), true);
  owner2.close();
  port2.close();

  // Restart on fresh port MUST fail closed
  const restarted = createAccessPort(ledger2, makeProfile(), 1);
  assert.equal(restarted.inspect().exit, -1);
  assert.equal(restarted.inspect().reason, "RESTART_REFUSED");
  assert.equal(restarted.lastJournalOutcome().stage, "RESTART_CHECK");
  assert.equal(restarted.lastJournalOutcome().exit, -1);
  assert.equal(restarted.lastJournalOutcome().evidence, 0);
});

test("fault injection: WRITE (error and short write) and SYNC failures persist durable refusal and block restart", async () => {
  const cases = [
    ["write-error", "observeHostIO(()=>writeSync(fd,b))", 'observeHostIO(()=>{throw Error("injected EIO");})', "WRITE", 0],
    ["write-short", "observeHostIO(()=>writeSync(fd,b))", "observeHostIO(()=>Math.max(0,b.length-4))", "WRITE", 0],
    ["sync-error", "observeHostIO(()=>fsyncSync(fd))", 'observeHostIO(()=>{throw Error("injected fsync EIO");})', "SYNC", 0],
  ];
  for (const [label, before, after, expectedStage, expectedEvidence] of cases) {
    const api = await importPatchedOwner((src) => {
      assert.equal(src.split(before).length, 2, label);
      return src.replace(before, after);
    });
    const dir = makeDir();
    const ledger = join(dir, "ledger");
    const journalPath = join(dir, "journal");
    const port = api.createAccessPort(ledger, makeProfile(), 0);
    const owner = api.createOwner(journalPath, 1, 4, 2, port);
    const req = makeRequest();
    const issued = port.decide(owner, req, validAcl);
    assert.equal(issued.exit, 1, label);

    // Trigger refusal record append -> hits injected WRITE / SYNC failure
    assert.equal(owner.consume(req), -1, label);
    const out = port.lastJournalOutcome();
    assert.equal(out.stage, expectedStage, label);
    assert.equal(out.exit, -1, label);
    assert.equal(out.evidence, expectedEvidence, label);
    assert.equal(out.refusalPersisted, true, label);
    assert.equal(out.lockdown, false, label);
    assert.equal(existsSync(ledger + ".refusal"), true, label);

    owner.close();
    port.close();

    // Fresh port on restart MUST block startup
    const restarted = createAccessPort(ledger, makeProfile(), 1);
    assert.equal(restarted.inspect().exit, -1, label);
    assert.equal(restarted.inspect().reason, "RESTART_REFUSED", label);
    assert.equal(restarted.lastJournalOutcome().exit, -1, label);
    assert.equal(restarted.lastJournalOutcome().evidence, expectedEvidence, label);
  }
});

test("fault injection: VERIFY failure (corrupt/truncated/hash mismatch) persists durable refusal and blocks restart even if file is restored", () => {
  const dir = makeDir();
  const ledger = join(dir, "ledger");
  const journalPath = join(dir, "journal");
  const port = createAccessPort(ledger, makeProfile(), 0);
  const owner = createOwner(journalPath, 1, 4, 2, port);
  const req = makeRequest();
  assert.equal(port.decide(owner, req, validAcl).exit, 1);
  // Record one valid refusal so journal has non-empty content
  assert.equal(owner.consume(req), -1);
  const anchor = owner.anchor();
  assert.equal(anchor.count, 1);
  assert.equal(verifyJournal(journalPath, anchor), true);
  const cleanBytes = readFileSync(journalPath);

  // Corrupt the journal (hash mismatch / truncated)
  writeFileSync(journalPath, cleanBytes.subarray(0, 12));
  assert.equal(verifyJournal(journalPath, anchor), false);
  const out = port.lastJournalOutcome();
  assert.equal(out.stage, "VERIFY");
  assert.equal(out.exit, -1);
  assert.equal(out.evidence, -1);
  assert.equal(out.refusalPersisted, true);
  assert.equal(existsSync(ledger + ".refusal"), true);

  owner.close();
  port.close();

  // Even if an external actor restores the journal bytes, restart MUST STILL BE BLOCKED
  writeFileSync(journalPath, cleanBytes);
  const restarted = createAccessPort(ledger, makeProfile(), 1);
  assert.equal(restarted.inspect().exit, -1);
  assert.equal(restarted.inspect().reason, "RESTART_REFUSED");
  assert.equal(restarted.lastJournalOutcome().stage, "RESTART_CHECK");
  assert.equal(restarted.lastJournalOutcome().exit, -1);
  assert.equal(restarted.lastJournalOutcome().evidence, -1);
});

test("fault injection: CLOSE failure persists durable refusal, blocks restart, and allows verified recovery clearance", async () => {
  const api = await importPatchedOwner((src) => {
    const target = "if(!observeHostIO(()=>closeSync(fd)).ok)return -1;";
    assert.equal(src.split(target).length, 2);
    return src.replace(target, 'if(!observeHostIO(()=>{closeSync(fd);throw Error("injected close failure");}).ok)return -1;');
  });
  const dir = makeDir();
  const ledger = join(dir, "ledger");
  const journalPath = join(dir, "journal");
  const port = api.createAccessPort(ledger, makeProfile(), 0);
  const owner = api.createOwner(journalPath, 1, 4, 2, port);
  assert.equal(owner.close(), -1);
  const out = port.lastJournalOutcome();
  assert.equal(out.stage, "CLOSE");
  assert.equal(out.exit, -1);
  assert.equal(out.evidence, 0);
  assert.equal(out.refusalPersisted, true);
  assert.equal(out.lockdown, false);
  port.close();

  // Restart is blocked before clearance
  const blocked = createAccessPort(ledger, makeProfile(), 1);
  assert.equal(blocked.inspect().exit, -1);
  assert.equal(blocked.inspect().reason, "RESTART_REFUSED");

  // Inspect refusal marker and test rejected clearance attempts
  const marker = inspectJournalRefusal(ledger);
  assert.equal(marker.exit, -1);
  assert.equal(marker.evidence, 0);
  assert.equal(marker.markerActive, 1);
  assert.equal(marker.digest.length, 64);

  assert.equal(clearJournalRefusal(ledger, {token: 0, expectedDigest: marker.digest, reason: "no-auth"}).exit, -1);
  assert.equal(clearJournalRefusal(ledger, {token: 1, expectedDigest: "0".repeat(64), reason: "wrong-digest"}).exit, -1);
  assert.equal(clearJournalRefusal(ledger, new Proxy({token: 1, expectedDigest: marker.digest, reason: "proxy"}, {})).exit, -1);
  // Still blocked after rejected clearance attempts
  assert.equal(createAccessPort(ledger, makeProfile(), 1).inspect().exit, -1);

  // Valid verified recovery clearance succeeds
  const cleared = clearJournalRefusal(ledger, {
    token: 1,
    expectedDigest: marker.digest,
    reason: "operator-verified-close-recovery",
  });
  assert.equal(cleared.exit, 1);
  assert.equal(cleared.evidence, 1);
  assert.equal(cleared.reason, "CLEARED");

  const afterClear = inspectJournalRefusal(ledger);
  assert.equal(afterClear.exit, 1);
  assert.equal(afterClear.evidence, 1);
  assert.equal(afterClear.markerActive, 0);

  // Fresh port can now reopen cleanly after verified recovery
  const reopened = createAccessPort(ledger, makeProfile(), 1);
  assert.equal(reopened.inspect().exit, 1);
  assert.equal(reopened.inspect().epoch, 2);
  reopened.close();
});

test("corrupt or truncated refusal marker on disk blocks restart with DENY", () => {
  const dir = makeDir();
  const ledger = join(dir, "ledger");
  const port = createAccessPort(ledger, makeProfile(), 0);
  port.close();

  writeFileSync(ledger + ".refusal", "{corrupt-json", "utf8");
  const restarted = createAccessPort(ledger, makeProfile(), 1);
  assert.equal(restarted.inspect().exit, -1);
  assert.equal(restarted.inspect().reason, "RESTART_REFUSED");
  assert.equal(restarted.lastJournalOutcome().evidence, -1);
  assert.equal(restarted.lastJournalOutcome().reason, "REFUSAL_CORRUPT");
});

test("fault injection: failure while persisting refusal marker enters immediate in-process hard-refusal lockdown", async () => {
  const api = await importPatchedOwner((src) => {
    const target = "const opened=observeHostIO(()=>openSync(markerPath,constants.O_WRONLY|constants.O_CREAT|constants.O_TRUNC|(constants.O_NOFOLLOW??0),0o600));";
    assert.equal(src.split(target).length, 2);
    return src.replace(target, 'const opened=observeHostIO(()=>{throw Error("injected refusal-marker open EIO");});');
  });
  const dir = makeDir();
  const ledger = join(dir, "ledger");
  const journalPath = join(dir, "journal");
  const port = api.createAccessPort(ledger, makeProfile(), 0);
  const owner = api.createOwner(journalPath, 1, 4, 2, port);
  const req = makeRequest();
  const issued = port.decide(owner, req, validAcl);
  assert.equal(issued.exit, 1);

  // Record a refusal, then corrupt journal to trigger persistRefusal -> marker open fails -> LOCKDOWN!
  assert.equal(owner.consume(req), -1);
  const anchor = owner.anchor();
  writeFileSync(journalPath, "TAMPERED");
  assert.equal(api.verifyJournal(journalPath, anchor), false);

  const out = port.lastJournalOutcome();
  assert.equal(out.stage, "REFUSAL_PERSIST");
  assert.equal(out.exit, -1);
  assert.equal(out.refusalPersisted, false);
  assert.equal(out.lockdown, true);
  assert.equal(out.reason, "REFUSAL_PERSIST_LOCKDOWN");

  // Port is now in hard-refusal lockdown: inspect, cancel, and decide all fail closed
  const inspected = port.inspect();
  assert.equal(inspected.exit, -1);
  assert.equal(inspected.reason, "LOCKDOWN");
  assert.equal(inspected.memory, -1);
  assert.equal(port.cancel(issued.ticket).exit, -1);
  assert.equal(port.decide(owner, req, validAcl).exit, -1);

  owner.close();
  port.close();
});

test("live-compiled WASM fail-closed mutation tests kill all journal failure & restart-refusal bypasses", async (t) => {
  const src = readFileSync(new URL("../../src/owner-journal.fungi", import.meta.url), "utf8");
  const mutants = [
    [
      "M1 unknown stage bypass",
      "    7 => return journalNormalizeObservedK3(observed)\n    _ => return -1",
      "    7 => return journalNormalizeObservedK3(observed)\n    _ => return 1",
      "journalStageOutcomeK3",
      [99, 1],
      -1,
    ],
    [
      "M2 normalize UNKNOWN->ALLOW",
      "  match observed {\n    1 => return 1\n    0 => return 0\n    _ => return 0\n  }",
      "  match observed {\n    1 => return 1\n    0 => return 1\n    _ => return 0\n  }",
      "journalNormalizeObservedK3",
      [0],
      0,
    ],
    [
      "M3 stageExit UNKNOWN->ALLOW",
      "  let verdict: Int = journalStageOutcomeK3(stage, observed)\n  match verdict {\n    1 => return 1\n    0 => return -1",
      "  let verdict: Int = journalStageOutcomeK3(stage, observed)\n  match verdict {\n    1 => return 1\n    0 => return 1",
      "journalStageExitK3",
      [3, 0],
      -1,
    ],
    [
      "M4 refusalGate bypass",
      "  let exitCode: Int = journalStageExitK3(stage, observed)\n  match exitCode {\n    1 => return 1\n    _ => return -1",
      "  let exitCode: Int = journalStageExitK3(stage, observed)\n  match exitCode {\n    1 => return 1\n    _ => return 1",
      "journalRefusalGateK3",
      [2, -1],
      -1,
    ],
    [
      "M5 lockdown persistObserved bypass",
      "  if persistObserved != 1 { return -1 }",
      "  if persistObserved != 1 { return 1 }",
      "journalLockdownGateK3",
      [0, 1],
      -1,
    ],
    [
      "M6 lockdown markerVerified bypass",
      "  if markerVerified != 1 { return -1 }",
      "  if markerVerified != 1 { return 1 }",
      "journalLockdownGateK3",
      [1, 0],
      -1,
    ],
    [
      "M7 refusalPersistence prior DENY upgrade",
      "  if markerVerified == -1 { return -1 }\n  if priorEvidence == -1 { return -1 }",
      "  if markerVerified == -1 { return -1 }\n  if priorEvidence == -1 { return 1 }",
      "journalRefusalPersistenceK3",
      [-1, 1, 1],
      -1,
    ],
    [
      "M8 restartGate active refusal bypass",
      "  if markerEvidence == 0 { return 0 }\n  return -1",
      "  if markerEvidence == 0 { return 0 }\n  return 1",
      "journalRestartGateK3",
      [1, 1, 1, 1, -1, 0],
      -1,
    ],
    [
      "M9 restartGate corrupt marker bypass",
      "  if markerReadable == -1 { return -1 }\n  if markerValid == -1 { return -1 }",
      "  if markerReadable == -1 { return -1 }\n  if markerValid == -1 { return 1 }",
      "journalRestartGateK3",
      [1, 1, -1, 1, -1, 0],
      -1,
    ],
    [
      "M10 restartExit UNKNOWN->ALLOW",
      "  match restartEvidence {\n    1 => return 1\n    0 => return -1",
      "  match restartEvidence {\n    1 => return 1\n    0 => return 1",
      "journalRestartExitK3",
      [0],
      -1,
    ],
    [
      "M11 recoveryClear digestMismatch bypass",
      "  if digestMatches != 1 { return -1 }",
      "  if digestMatches != 1 { return 1 }",
      "journalRecoveryClearK3",
      [1, 1, 1, 0, 1],
      -1,
    ],
  ];

  let killed = 0;
  for (const [name, find, replace, fn, args, expected] of mutants) {
    assert.equal(src.split(find).length, 2, name + " anchor not unique");
    const mutated = await compile(src.replace(find, replace), "owner-journal-mutant.fungi");
    assert.equal(journalGate[fn](...args), expected, name + " baseline");
    assert.notEqual(mutated.exports[fn](...args), expected, name + " survived");
    killed++;
  }
  assert.equal(killed, mutants.length);
  t.diagnostic(JSON.stringify({killed, total: mutants.length}));
});
