import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawn, spawnSync} from "node:child_process";
import {DatabaseSync} from "node:sqlite";
import {
  ALLOCATION_STATE as S, ALLOCATION_LIFECYCLE_PIN, loadAllocationLifecycleGate,
  openAllocationLifecycle,
} from "../../host/allocation-lifecycle.mjs";
import {buildAllocationLifecycleGate} from "../../wasm/allocation-lifecycle-gate.mjs";
import * as ownerApi from "../../host/owner.mjs";
import {createGovernedMemory} from "../../host/governed-memory.mjs";
import {openUnifiedAllocationOwner, UAO_STATE} from "../../host/unified-allocation-ownership.mjs";

const hostUrl = new URL("../../host/allocation-lifecycle.mjs", import.meta.url).href;
const sha = b => createHash("sha256").update(b).digest("hex");
const tuple = (allocationId = 1, generation = 1, epoch = 1) => ({epoch, allocationId, generation});
const request = (allocationId = 1, bytes = 1, generation = 1, epoch = 1) => ({...tuple(allocationId, generation, epoch), bytes});

function reply(frame, changes = {}) {
  return {...frame, alive: 1, wipe: 1, readBack: 1, unmapped: 1, closed: 1, ...changes};
}

function fixture(t, overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-allocation-lifecycle-"));
  const f = {
    dir, dbPath: path.join(dir, "lifecycle.sqlite"), calls: [], sessions: [],
    auth: () => 1, hook: () => undefined,
  };
  f.worker = {};
  for (const method of ["bind", "use", "wipeAndRelease"]) {
    f.worker[method] = frame => {
      f.calls.push(method);
      const custom = f.hook(method, frame);
      return custom === undefined ? reply(frame) : custom;
    };
  }
  f.options = (changes = {}) => ({
    dbPath: f.dbPath, mode: "create", epoch: 1, ownerId: 1, pageSize: 4096,
    ceilingPages: 4, maxSlots: 4, authorize: op => f.auth(op), worker: f.worker, ...changes,
  });
  f.open = (changes = {}) => {
    const s = openAllocationLifecycle(f.options(changes));
    if (s.ok) f.sessions.push(s);
    return s;
  };
  f.s = f.open(overrides);
  assert.equal(f.s.ok, true, JSON.stringify(f.s));
  f.raw = () => {
    const db = new DatabaseSync(f.dbPath);
    try { return JSON.parse(db.prepare("SELECT body FROM lifecycle WHERE id=1").get().body); }
    finally { db.close(); }
  };
  f.rewrite = (change, rehash = true) => {
    const db = new DatabaseSync(f.dbPath);
    try {
      const l = JSON.parse(db.prepare("SELECT body FROM lifecycle WHERE id=1").get().body);
      change(l);
      const body = JSON.stringify(l);
      if (rehash) db.prepare("UPDATE lifecycle SET body=?, digest=? WHERE id=1").run(body, sha(body));
      else db.prepare("UPDATE lifecycle SET body=? WHERE id=1").run(body);
    } finally { db.close(); }
  };
  f.live = (id = 1, bytes = 1) => {
    const r = f.s.reserve(request(id, bytes));
    assert.equal(r.k3, 1, JSON.stringify(r));
    const c = f.s.commit(tuple(id));
    assert.equal(c.k3, 1, JSON.stringify(c));
    return tuple(id);
  };
  t.after(() => {
    for (const s of f.sessions) s.close();
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3});
  });
  return f;
}

function refused(r, k3 = undefined) {
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.ok(r.k3 === -1 || r.k3 === 0, JSON.stringify(r));
  if (k3 !== undefined) assert.equal(r.k3, k3, JSON.stringify(r));
}

test("lifecycle WASM is reproducible, pinned and has zero imports", async () => {
  const built = await buildAllocationLifecycleGate();
  const bytes = fs.readFileSync(new URL("../../wasm/allocation_lifecycle_gate.wasm", import.meta.url));
  assert.deepEqual(Buffer.from(built.wasm), bytes);
  assert.equal(bytes.length, ALLOCATION_LIFECYCLE_PIN.size);
  assert.equal(sha(bytes), ALLOCATION_LIFECYCLE_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
  const source = fs.readFileSync(new URL("../../src/allocation-lifecycle-gate.fungi", import.meta.url), "utf8");
  assert.equal(built.manifest.artifacts["src/allocation-lifecycle-gate.fungi"].sha256, sha(source));
  for (const line of source.split("\n")) {
    if (line.trim().startsWith("///")) continue;
    assert.equal(/\b(elseif|elif|try|catch|throw|null|NaN)\b|else\s+if/.test(line), false, line);
  }
});

test("lifecycle policy enumerates only permitted transitions", () => {
  const {gate: g, k3} = loadAllocationLifecycleGate();
  assert.equal(k3, 1);
  const allowed = new Map([
    ["1:0", 1], ["2:1", 6], ["3:6", 2], ["4:2", 7], ["5:7", 2],
    ["6:2", 3], ["7:3", 5], ["8:1", 5], ["10:1", 2],
    ["9:1", 4], ["9:2", 4], ["9:3", 4], ["9:6", 4], ["9:7", 4],
  ]);
  for (let op = 0; op <= 11; op++) {
    for (let state = -1; state <= 8; state++) {
      const expected = allowed.get(op + ":" + state) ?? -1;
      assert.equal(g.allocationLifecycleNext(op, state), expected, op + ":" + state);
      for (let dest = 0; dest <= 7; dest++) {
        assert.equal(g.allocationLifecycleTransitionK3(op, state, dest, 1, 1, 1, 1),
          expected !== -1 && dest === expected ? 1 : -1);
      }
    }
  }
  for (let state = 0; state <= 8; state++) {
    const expected = [1, 2, 3, 4, 6, 7].includes(state) ? 4 : state === 5 ? 5 : -1;
    assert.equal(g.allocationLifecycleRestart(state, 1), expected);
    assert.equal(g.allocationLifecycleRestart(state, 0), -1);
    assert.equal(g.allocationLifecycleRestart(state, -1), -1);
  }
  for (const evidence of [-1, 0, 2]) {
    for (let i = 0; i < 4; i++) {
      const args = [2, 1, 6, 1, 1, 1, 1];
      args[3 + i] = evidence;
      assert.equal(g.allocationLifecycleTransitionK3(...args), evidence === -1 ? -1 : 0);
    }
  }
  assert.equal(g.allocationLifecycleTransitionK3(2, 1, 6, 0, -1, 1, 1), -1);
  for (const [bytes, pages] of [[1, 1], [4096, 1], [4097, 2], [8192, 2]]) {
    assert.equal(g.allocationLifecyclePages(bytes, 4096), pages);
  }
  for (const [bytes, page] of [[0, 4096], [-1, 4096], [1, 0], [1, 4097], [1, 134217728], [2147483647, 4096]]) {
    assert.equal(g.allocationLifecyclePages(bytes, page), -1);
  }
});

test("reserve, commit, use and release follow durable states and refund once", t => {
  const f = fixture(t);
  const seen = [];
  f.hook = (method, frame) => { seen.push([method, f.raw().allocations[0].state]); return undefined; };
  const r = f.s.reserve(request(1, 4097));
  assert.equal(r.k3, 1);
  assert.equal(r.state, S.RESERVED);
  assert.equal(r.chargedPages, 2);
  assert.equal(f.s.commit(tuple()).state, S.LIVE);
  assert.equal(f.s.use(tuple()).state, S.LIVE);
  const done = f.s.release(tuple());
  assert.equal(done.k3, 1);
  assert.equal(done.state, S.RELEASED);
  assert.deepEqual(seen, [["bind", S.BINDING], ["use", S.USING], ["wipeAndRelease", S.WIPING]]);
  const snap = f.s.snapshot();
  assert.equal(snap.usedPages, 0);
  assert.equal(snap.activeSlots, 0);
  refused(f.s.release(tuple()), -1);
  refused(f.s.cancel(tuple()), -1);
  refused(f.s.use(tuple()), -1);
  refused(f.s.commit(tuple()), -1);
  refused(f.s.quarantine(tuple()), -1);
  refused(f.s.reserve(request(1)), -1);
  assert.equal(f.s.snapshot().usedPages, 0);
  assert.deepEqual(f.calls, ["bind", "use", "wipeAndRelease"]);
  assert.equal(f.s.reserve(request(1, 1, 2)).k3, 1);
  refused(f.s.release(tuple(1, 1)), -1);
  assert.equal(f.s.cancel(tuple(1, 2)).state, S.RELEASED);
  refused(f.s.cancel(tuple(1, 2)), -1);
});

test("unreserved allocations and caller-supplied accounting never reach the worker", t => {
  const f = fixture(t);
  for (const method of ["commit", "use", "release", "cancel", "quarantine"]) {
    refused(f.s[method](tuple(99)), -1);
  }
  for (const extra of [{usedPages: 0}, {total: 0}, {chargedPages: 0}, {state: 1}, {untouchedProof: 1}]) {
    refused(f.s.reserve({...request(), ...extra}), -1);
  }
  for (const bad of [0, -1, 1.5, NaN, Infinity, "1", -0, 2147483648]) {
    refused(f.s.reserve(request(1, bad)), -1);
  }
  let reads = 0;
  const getter = {...request()};
  Object.defineProperty(getter, "bytes", {enumerable: true, get() { reads++; return 1; }});
  refused(f.s.reserve(getter), -1);
  refused(f.s.reserve(new Proxy(request(), {})), -1);
  assert.equal(reads, 0);
  refused(f.s.reserve(request(1, 1, 1, 2)), -1);
  assert.equal(f.s.snapshot().allocations.length, 0);
  assert.equal(f.s.reserve(request()).k3, 1);
  refused(f.s.use(tuple()), -1);
  refused(f.s.release(tuple()), -1);
  refused(f.s.reserve(request(1, 1, 2)), -1);
  refused(f.s.cancel({...tuple(), untouchedProof: 1}), -1);
  assert.deepEqual(f.calls, []);
  assert.equal(f.s.commit(tuple()).k3, 1);
  refused(f.s.cancel(tuple()), -1);
  refused(f.s.commit(tuple()), -1);
  assert.deepEqual(f.calls, ["bind"]);
});

test("page ceiling, slot ceiling and ledger versions are enforced across connections", t => {
  const f = fixture(t, {ceilingPages: 3, maxSlots: 2});
  const other = f.open({mode: "attach", ceilingPages: 3, maxSlots: 2});
  assert.equal(other.ok, true);
  const version = f.s.snapshot().version;
  assert.equal(f.s.reserve({...request(1, 8192), expectedVersion: version}).k3, 1);
  assert.equal(other.reserve({...request(2), expectedVersion: version}).reason, "stale-ledger-version");
  refused(other.reserve(request(2, 8192)), -1);
  assert.equal(other.reserve(request(2, 4096)).k3, 1);
  refused(f.s.reserve(request(3, 1)), -1);
  assert.equal(f.s.snapshot().usedPages, 3);
  assert.equal(other.cancel(tuple(2)).k3, 1);
  assert.equal(f.s.reserve(request(3, 1)).k3, 1);
  assert.equal(f.s.cancel(tuple(1)).k3, 1);
  assert.equal(f.s.cancel(tuple(3)).k3, 1);
  assert.equal(f.s.reserve(request(4, 1)).k3, 1);
  assert.equal(f.s.reserve(request(5, 1)).k3, 1);
  refused(f.s.reserve(request(6, 1)), -1);
});

test("fresh authority is required for every operation and unknown evidence withholds", t => {
  const f = fixture(t);
  for (const value of [0, -1, undefined, true, 2]) {
    f.auth = () => value;
    refused(f.s.reserve(request()), value === -1 ? -1 : 0);
  }
  f.auth = () => { throw new Error("authority unavailable"); };
  refused(f.s.reserve(request()), 0);
  f.auth = () => 1;
  const a = f.live(1);
  assert.equal(f.s.reserve(request(2)).k3, 1);
  const before = f.calls.length;
  f.auth = () => 0;
  refused(f.s.commit(tuple(2)), 0);
  refused(f.s.cancel(tuple(2)), 0);
  refused(f.s.use(a), 0);
  refused(f.s.release(a), 0);
  refused(f.s.quarantine(a), 0);
  refused(f.s.snapshot(), 0);
  assert.equal(f.calls.length, before);
  f.auth = op => op.operation === "use-complete" ? -1 : 1;
  const revoked = f.s.use(a);
  refused(revoked, -1);
  assert.equal(revoked.state, S.QUARANTINED);
  f.auth = () => 1;
  assert.equal(f.s.snapshot().quarantinedPages, 1);
});

test("worker death, mismatched replies and wipe failures quarantine without refund", t => {
  const cases = [
    ["commit", "bind", () => { throw new Error("worker died"); }, 0],
    ["use", "use", frame => reply(frame, {alive: -1}), -1],
    ["commit", "bind", frame => reply(frame, {generation: 2}), -1],
    ["commit", "bind", frame => { const r = reply(frame); delete r.epoch; return r; }, 0],
    ["release", "wipeAndRelease", frame => { const r = reply(frame); delete r.epoch; return r; }, 0],
    ["release", "wipeAndRelease", frame => reply(frame, {wipe: -1}), -1],
    ["release", "wipeAndRelease", frame => reply(frame, {readBack: 0}), 0],
    ["release", "wipeAndRelease", frame => reply(frame, {unmapped: 0}), 0],
    ["release", "wipeAndRelease", frame => reply(frame, {closed: -1}), -1],
    ["release", "wipeAndRelease", frame => reply(frame, {ownerId: 2}), -1],
    ["release", "wipeAndRelease", () => Promise.resolve({}), 0],
  ];
  for (const [operation, method, action, expected] of cases) {
    const f = fixture(t);
    assert.equal(f.s.reserve(request(1, 5000)).k3, 1);
    if (operation !== "commit") assert.equal(f.s.commit(tuple()).k3, 1);
    f.hook = (m, frame) => m === method ? action(frame) : undefined;
    const r = f.s[operation](tuple());
    refused(r, expected);
    assert.equal(r.state, S.QUARANTINED);
    f.hook = () => undefined;
    for (const next of ["commit", "use", "release", "cancel", "quarantine"]) refused(f.s[next](tuple()), -1);
    refused(f.s.reserve(request(1, 1, 2)), -1);
    const snap = f.s.snapshot();
    assert.equal(snap.usedPages, 2);
    assert.equal(snap.quarantinedPages, 2);
  }
});

test("reentrant worker calls cannot cancel, release or close an in-flight allocation", t => {
  const f = fixture(t);
  const other = f.open({mode: "attach"});
  assert.equal(f.s.reserve(request()).k3, 1);
  f.hook = method => {
    if (method === "bind") {
      assert.equal(f.s.cancel(tuple()).reason, "reentrant-operation");
      assert.equal(f.s.close().reason, "reentrant-operation");
      refused(other.cancel(tuple()), -1);
      refused(other.commit(tuple()), -1);
    }
    if (method === "use") refused(other.release(tuple()), -1);
    if (method === "wipeAndRelease") {
      refused(other.release(tuple()), -1);
      refused(other.use(tuple()), -1);
    }
    return undefined;
  };
  assert.equal(f.s.commit(tuple()).k3, 1);
  assert.equal(f.s.use(tuple()).k3, 1);
  assert.equal(f.s.release(tuple()).k3, 1);
});

test("storage failure before worker dispatch prevents the effect and fences the session", t => {
  const f = fixture(t);
  assert.equal(f.s.reserve(request()).k3, 1);
  const db = new DatabaseSync(f.dbPath);
  db.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON lifecycle BEGIN SELECT RAISE(ABORT, 'injected'); END;");
  db.close();
  refused(f.s.commit(tuple()), 0);
  assert.deepEqual(f.calls, []);
  assert.equal(f.raw().allocations[0].state, S.RESERVED);
  assert.equal(f.s.cancel(tuple()).reason, "session-fenced");
});

test("storage failure after worker dispatch retains the durable in-flight charge", t => {
  const f = fixture(t);
  const a = f.live();
  f.hook = method => {
    if (method === "wipeAndRelease") {
      const db = new DatabaseSync(f.dbPath);
      db.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON lifecycle BEGIN SELECT RAISE(ABORT, 'injected'); END;");
      db.close();
    }
    return undefined;
  };
  refused(f.s.release(a), 0);
  assert.equal(f.raw().allocations[0].state, S.WIPING);
  assert.equal(f.s.release(a).reason, "session-fenced");
  const db = new DatabaseSync(f.dbPath);
  db.exec("DROP TRIGGER fail_write");
  db.close();
  const restarted = f.open({mode: "restart"});
  assert.equal(restarted.ok, true);
  const snap = restarted.snapshot();
  assert.equal(snap.allocations[0].state, S.QUARANTINED);
  assert.equal(snap.usedPages, 1);
});

test("restart quarantines every outstanding allocation, preserves terminal records and fences old sessions", t => {
  const f = fixture(t, {ceilingPages: 8, maxSlots: 8});
  const cfg = {ceilingPages: 8, maxSlots: 8};
  assert.equal(f.s.reserve(request(1)).k3, 1);
  f.live(2);
  f.live(3);
  assert.equal(f.s.release(tuple(3)).k3, 1);
  assert.equal(f.s.reserve(request(4)).k3, 1);
  assert.equal(f.s.quarantine(tuple(4)).state, S.QUARANTINED);
  f.auth = () => 0;
  refused(f.open({...cfg, mode: "restart"}), 0);
  f.auth = () => 1;
  refused(f.open({...cfg, mode: "restart", ceilingPages: 9}), -1);
  const restarted = f.open({...cfg, mode: "restart"});
  assert.equal(restarted.ok, true);
  assert.equal(restarted.epoch, 2);
  const snap = restarted.snapshot();
  assert.deepEqual(snap.allocations.map(a => a.state), [4, 4, 5, 4]);
  assert.equal(snap.usedPages, 3);
  assert.equal(snap.quarantinedPages, 3);
  assert.equal(f.s.cancel(tuple(1)).reason, "session-superseded");
  refused(restarted.cancel(tuple(1, 1, 2)), -1);
  refused(restarted.reserve(request(1, 1, 2, 2)), -1);
  assert.equal(restarted.reserve(request(3, 1, 2, 2)).k3, 1);
  refused(f.open({...cfg, mode: "attach"}), -1);
  refused(f.open({...cfg, mode: "create"}));
});

test("restart during a worker call prevents the late worker result from releasing or reviving memory", t => {
  const f = fixture(t);
  const a = f.live();
  let restarted;
  f.hook = method => {
    if (method === "wipeAndRelease") restarted = f.open({mode: "restart"});
    return undefined;
  };
  const r = f.s.release(a);
  assert.equal(r.reason, "session-superseded");
  assert.equal(restarted.snapshot().allocations[0].state, S.QUARANTINED);
  assert.equal(restarted.snapshot().usedPages, 1);
});

test("tampered ledgers fail closed and closed sessions refuse operations", t => {
  const f = fixture(t);
  f.live();
  const original = f.raw();
  f.rewrite(l => { l.allocations[0].state = 5; }, false);
  refused(f.s.release(tuple()), -1);
  refused(f.open({mode: "attach"}), -1);
  f.rewrite(l => { Object.assign(l, structuredClone(original)); l.allocations[0].chargedPages = 3; });
  refused(f.s.snapshot(), -1);
  f.rewrite(l => { Object.assign(l, structuredClone(original)); });
  assert.equal(f.s.snapshot().k3, 1);
  assert.equal(f.s.close().k3, 1);
  assert.equal(f.s.release(tuple()).reason, "closed");
  assert.equal(f.raw().allocations[0].state, S.LIVE);
  refused(f.open({mode: "attach", dbPath: path.join(f.dir, "missing.sqlite")}), 0);
  assert.equal(fs.existsSync(path.join(f.dir, "missing.sqlite")), false);
});

function childCode() {
  return [
    'import fs from "node:fs";',
    'const {openAllocationLifecycle} = await import(process.argv[1]);',
    'const c = JSON.parse(process.argv[2]);',
    'const ok = frame => ({...frame, alive: 1, wipe: 1, readBack: 1, unmapped: 1, closed: 1});',
    'const step = method => frame => { if (c.crash === method) process.exit(73); return ok(frame); };',
    'const s = openAllocationLifecycle({...c.config, authorize: () => 1,',
    '  worker: {bind: step("bind"), use: step("use"), wipeAndRelease: step("wipeAndRelease")}});',
    'if (!s.ok) { console.log(JSON.stringify(s)); process.exit(2); }',
    'const t = {epoch: 1, allocationId: c.id, generation: 1};',
    'if (c.race) {',
    '  fs.writeFileSync(c.ready, "1");',
    '  while (!fs.existsSync(c.go)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);',
    '}',
    'const r = s.reserve({...t, bytes: 4096});',
    'if (c.crash) { s.commit(t); s.use(t); s.release(t); }',
    'console.log(JSON.stringify(r));',
    's.close();',
  ].join("\n");
}
function config(f) {
  return {dbPath: f.dbPath, mode: "attach", epoch: 1, ownerId: 1, pageSize: 4096, ceilingPages: 4, maxSlots: 4};
}

test("abrupt process exit during bind, use or release is quarantined after restart", t => {
  for (const [method, state] of [["bind", S.BINDING], ["use", S.USING], ["wipeAndRelease", S.WIPING]]) {
    const f = fixture(t);
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", childCode(), hostUrl,
      JSON.stringify({config: config(f), id: 1, crash: method})], {encoding: "utf8", timeout: 20000, windowsHide: true});
    assert.equal(child.status, 73, child.stderr + child.stdout);
    assert.equal(f.raw().allocations[0].state, state);
    refused(f.s.cancel(tuple()), -1);
    refused(f.s.commit(tuple()), -1);
    refused(f.s.release(tuple()), -1);
    const restarted = f.open({mode: "restart"});
    assert.equal(restarted.ok, true);
    const snap = restarted.snapshot();
    assert.equal(snap.allocations[0].state, S.QUARANTINED);
    assert.equal(snap.usedPages, 1);
    refused(restarted.reserve(request(1, 1, 2, 2)), -1);
  }
});

test("separate processes racing for the last page produce exactly one reservation", async t => {
  const f = fixture(t);
  assert.equal(f.s.reserve(request(1, 4096 * 3)).k3, 1);
  const go = path.join(f.dir, "go");
  const children = [2, 3, 4].map(id => {
    const ready = path.join(f.dir, "ready-" + id);
    const child = spawn(process.execPath, ["--input-type=module", "-e", childCode(), hostUrl,
      JSON.stringify({config: config(f), id, race: true, ready, go})], {windowsHide: true});
    let out = "", err = "";
    child.stdout.on("data", d => { out += d; });
    child.stderr.on("data", d => { err += d; });
    const done = new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", code => resolve({code, out, err}));
    });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    return {ready, done};
  });
  const deadline = Date.now() + 20000;
  while (!children.every(c => fs.existsSync(c.ready)) && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 10));
  }
  fs.writeFileSync(go, "1");
  const results = await Promise.all(children.map(c => c.done));
  for (const r of results) assert.equal(r.code, 0, r.err + r.out);
  assert.equal(results.map(r => JSON.parse(r.out)).filter(r => r.k3 === 1).length, 1);
  assert.equal(f.s.snapshot().usedPages, 4);
});

const keys = "owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good = [1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
function ownerRequest(changes = {}) {
  const data = Object.fromEntries(keys.map((k, i) => [k, good[i]]).filter(([k]) => !k.startsWith("expected")));
  const {chunk, used, ceiling, active, chunks, ...rest} = data;
  return {...rest, bytes: chunk, ...changes};
}
const ownerAcl = () => ({owner: 1, allocation: 4, generation: 2, op: 0, grant: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, effectAuth: 1});
const profile = () => ({page: 4096, cap: 8192, applicable: 8192, outside: 0, slots: 2, measured: 1, expires: Date.now() + 30000});

function ownerFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-owner-lifecycle-"));
  const f = {dir, ledger: path.join(dir, "ledger"), ports: [], owners: []};
  f.port = ownerApi.createAccessPort(f.ledger, profile(), 0);
  f.ports.push(f.port);
  f.owner = ownerApi.createOwner(path.join(dir, "journal"), 1, 4, 2, f.port);
  f.owners.push(f.owner);
  f.charges = () => {
    const db = new DatabaseSync(f.ledger, {readOnly: true});
    try { return db.prepare("SELECT state, cost FROM charges").all().map(r => ({...r})); }
    finally { db.close(); }
  };
  t.after(() => {
    for (const o of f.owners) { try { o.close(); } catch {} }
    for (const p of f.ports) { try { p.close(); } catch {} }
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3});
  });
  return f;
}

test("owner ledger reserves, cancels and restarts through the lifecycle gate", async t => {
  const f = ownerFixture(t);
  const first = f.port.decide(f.owner, ownerRequest(), ownerAcl());
  assert.equal(first.exit, 1, JSON.stringify(first));
  assert.deepEqual(f.charges(), [{state: 1, cost: 4096}]);
  assert.equal(f.port.cancel(first.ticket).exit, 1);
  assert.deepEqual(f.charges(), [{state: 5, cost: 4096}]);
  assert.notEqual(f.port.cancel(first.ticket).exit, 1);

  const g = fixture(t);
  const options = g.options({dbPath: path.join(f.dir, "owned.sqlite")});
  const owned = await ownerApi.openOwnerAllocationLifecycle(f.port, options);
  assert.equal(owned.ok, true, JSON.stringify(owned));
  f.owners.push(owned);
  assert.equal(owned.reserve(request()).k3, 1);
  assert.equal(owned.commit(tuple()).k3, 1);
  assert.equal(owned.release(tuple()).k3, 1);
  refused(await ownerApi.openOwnerAllocationLifecycle({}, options), -1);

  const nextGeneration = f.owner.handle().generation;
  const second = f.port.decide(f.owner, ownerRequest({generation: nextGeneration}), {...ownerAcl(), generation: nextGeneration});
  assert.equal(second.exit, 1, JSON.stringify(second));
  f.owner.close();
  f.port.close();
  refused(owned.reserve(request(2)));
  const next = ownerApi.createAccessPort(f.ledger, profile(), 1);
  f.ports.push(next);
  assert.deepEqual(f.charges().map(c => c.state), [5, 4]);
});

test("governed memory requires fresh owner ACL authority for the allocation lifecycle", async t => {
  const f = fixture(t);
  const memory = createGovernedMemory();
  const tag = memory.register("flow.bob", "protected", "Secret");
  const state = {grant: 1, cachedAuth: 0, reads: 0};
  const provider = () => ({
    aclSource: () => {
      state.reads++;
      return {
        readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
        entries: [{principal: "flow.bob", resource: tag.id, action: "write", effect: state.grant}],
      };
    },
    effectAuth: 1,
    cachedAuth: state.cachedAuth,
  });
  const options = f.options({dbPath: path.join(f.dir, "governed.sqlite")});
  delete options.authorize;
  refused(await memory.openAllocations(tag.id, "flow.bob", {...options, authorize: () => 1}, provider), -1);
  refused(await memory.openAllocations(tag.id, "flow.bob", options, undefined), 0);
  refused(await memory.openAllocations(tag.id, "flow.alice", options, provider));
  const s = await memory.openAllocations(tag.id, "flow.bob", options, provider);
  assert.equal(s.ok, true, JSON.stringify(s));
  f.sessions.push(s);
  assert.equal(s.reserve(request()).k3, 1);
  assert.equal(s.commit(tuple()).k3, 1);
  state.cachedAuth = 1;
  refused(s.use(tuple()));
  state.cachedAuth = 0;
  state.grant = -1;
  refused(s.release(tuple()));
  assert.deepEqual(f.calls, ["bind"]);
  state.grant = 1;
  assert.equal(s.use(tuple()).k3, 1);
  assert.equal(s.release(tuple()).k3, 1);
  assert.ok(state.reads >= 8);
});

test("unified allocation ledger records binding before dispatch and refuses cancellation after interruption", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-unified-lifecycle-"));
  const dbPath = path.join(dir, "unified.sqlite");
  const cfg = {dbPath, epoch: 1, pageSize: 4096, ceilingPages: 2, maxSlots: 2};
  let u = openUnifiedAllocationOwner(cfg);
  t.after(() => { u.close(); fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3}); });
  assert.equal(u.reserve(request()).k3, 1);
  let during;
  let cancelled;
  const bound = u.bindWorker(tuple(), {
    bind(frame) {
      during = u.inspectAllocation(1, 1, 1);
      cancelled = u.cancelUntouched({...tuple(), untouchedProof: 1});
      return {workerAlive: 1, workerExitCode: 0, crashConfirmed: 0,
        workerEpoch: frame.epoch, workerAllocationId: frame.allocationId,
        workerGeneration: frame.generation, workerBoundEvidence: 1};
    },
  });
  assert.equal(during.workerBound, 2);
  refused(cancelled, -1);
  assert.equal(bound.k3, 1);

  // Simulate a process that stopped after recording the binding start.
  assert.equal(u.reserve(request(2)).k3, 1);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("CREATE TRIGGER stop_bind BEFORE UPDATE ON allocations WHEN NEW.allocation_id = 2 AND NEW.state = 2 BEGIN SELECT RAISE(ABORT, 'interrupted'); END;");
  } finally { db.close(); }
  const interrupted = u.bindWorker(tuple(2), {
    bind(frame) {
      return {workerAlive: 1, workerExitCode: 0, crashConfirmed: 0,
        workerEpoch: frame.epoch, workerAllocationId: frame.allocationId,
        workerGeneration: frame.generation, workerBoundEvidence: 1};
    },
  });
  refused(interrupted);
  u.close();
  u = openUnifiedAllocationOwner({dbPath});
  assert.equal(u.ok, true);
  assert.equal(u.inspectAllocation(1, 2, 1).state, UAO_STATE.RESERVED);
  assert.equal(u.inspectAllocation(1, 2, 1).workerBound, 2);
  refused(u.cancelUntouched({...tuple(2), untouchedProof: 1}), -1);
  let calls = 0;
  refused(u.bindWorker(tuple(2), {bind() { calls++; }}), -1);
  assert.equal(calls, 0);
  assert.equal(u.snapshot().usedPages, 2);
});
