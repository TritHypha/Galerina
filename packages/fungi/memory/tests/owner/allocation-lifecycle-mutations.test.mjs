import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";

const mem = new URL("../../", import.meta.url);
const url = p => new URL(p, mem);
const read = p => fs.readFileSync(url(p), "utf8");
const sha = b => createHash("sha256").update(b).digest("hex");
const tuple = (allocationId = 1, generation = 1, epoch = 1) => ({epoch, allocationId, generation});
const request = (allocationId = 1, bytes = 1, generation = 1, epoch = 1) => ({...tuple(allocationId, generation, epoch), bytes});
const reply = (frame, changes = {}) => ({...frame, alive: 1, wipe: 1, readBack: 1, unmapped: 1, closed: 1, ...changes});

function replaceOnce(text, before, after) {
  assert.equal(text.split(before).length, 2, "unique mutation anchor: " + before);
  return text.replace(before, () => after);
}
let serial = 0;
async function load(file, changes = []) {
  const base = url(file);
  let text = read(file);
  for (const [before, after] of changes) text = replaceOnce(text, before, after);
  text = text.replaceAll("import.meta.url", JSON.stringify(base.href));
  text = text.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']+)\2/g,
    (_, prefix, quote, spec) => prefix + JSON.stringify(new URL(spec, base).href));
  text += "\n// allocation lifecycle variant " + (++serial) + "\n";
  return import("data:text/javascript;base64," + Buffer.from(text).toString("base64"));
}

function fixture(t, api) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-lifecycle-mutant-"));
  const f = {dir, dbPath: path.join(dir, "l.sqlite"), calls: [], auth: () => 1, hook: () => undefined, sessions: []};
  f.worker = {};
  for (const method of ["bind", "use", "wipeAndRelease"]) {
    f.worker[method] = frame => {
      f.calls.push(method);
      const value = f.hook(method, frame);
      return value === undefined ? reply(frame) : value;
    };
  }
  f.options = (changes = {}) => ({
    dbPath: f.dbPath, mode: "create", epoch: 1, ownerId: 1, pageSize: 4096,
    ceilingPages: 4, maxSlots: 4, authorize: op => f.auth(op), worker: f.worker, ...changes,
  });
  f.open = changes => {
    const s = api.openAllocationLifecycle(f.options(changes));
    if (s.ok) f.sessions.push(s);
    return s;
  };
  f.s = f.open({});
  assert.equal(f.s.ok, true);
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
      if (rehash) db.prepare("UPDATE lifecycle SET body=?,digest=? WHERE id=1").run(body, sha(body));
      else db.prepare("UPDATE lifecycle SET body=? WHERE id=1").run(body);
    } finally { db.close(); }
  };
  f.live = (id = 1) => {
    assert.equal(f.s.reserve(request(id)).k3, 1);
    assert.equal(f.s.commit(tuple(id)).k3, 1);
    return tuple(id);
  };
  t.after(() => {
    for (const s of f.sessions) { try { s.close(); } catch {} }
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3});
  });
  return f;
}

const H = "host/allocation-lifecycle.mjs";
const hostMutants = [];
function hm(name, before, after, check, file = H) {
  hostMutants.push({name, file, changes: [[before, after]], check});
}

hostMutants.push({
  name: "binding intent is not persisted before worker dispatch",
  file: H,
  changes: [[
    'const auth = permission(name, tupleOf(found.a));\n      return commitResult(change(g, l, found.a, begin, auth, 1));',
    'const auth = permission(name, tupleOf(found.a));\n      const begun = change(g, l, found.a, begin, auth, 1);\n      if (begun.ok && begin === 2) { found.a.state = 1; saveLedger(db, l); }\n      return commitResult(begun);',
  ]],
  check(api, t) {
    const f = fixture(t, api);
    assert.equal(f.s.reserve(request()).k3, 1);
    let seen;
    f.hook = () => { seen = f.raw().allocations[0].state; return undefined; };
    f.s.commit(tuple());
    assert.equal(seen, 6);
  },
});

hm("worker dispatch ignores a refused start",
  "if (!started.ok) return started;",
  "if (!started.ok) return {ok: false, k3: -1, ...started, ignored: observe(() => worker[method]({}))};",
  (api, t) => {
    const f = fixture(t, api);
    assert.equal(f.s.use(tuple()).ok, false);
    assert.equal(f.calls.length, 0);
  });

hm("transition refusal is ignored",
  'if (verdict !== 1) return fail(verdict, "transition-refused", {state: a.state});',
  'if (false) return fail(verdict, "transition-refused", {state: a.state});',
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.auth = () => 0;
    assert.equal(f.s.release(tuple()).ok, false);
    assert.deepEqual(f.calls, ["bind"]);
  });

hm("reservation ignores the policy verdict",
  'if (verdict !== 1) return abort(fail(verdict, "reservation-refused"));',
  'if (false) return abort(fail(verdict, "reservation-refused"));',
  (api, t) => {
    const f = fixture(t, api);
    f.auth = () => 0;
    assert.equal(f.s.reserve(request()).ok, false);
    assert.equal(f.raw().allocations.length, 0);
  });

hm("reservation accepts a foreign epoch",
  'if (q.epoch !== l.epoch) return abort(fail(-1, "allocation-binding-refused"));',
  'if (false) return abort(fail(-1, "allocation-binding-refused"));',
  (api, t) => {
    const f = fixture(t, api);
    assert.equal(f.s.reserve(request(1, 1, 1, 2)).ok, false);
  });

hm("stale ledger version is accepted",
  'if (Object.hasOwn(q, "expectedVersion") && q.expectedVersion !== l.version)',
  'if (false)',
  (api, t) => {
    const f = fixture(t, api);
    assert.equal(f.s.reserve(request(1)).k3, 1);
    assert.equal(f.s.reserve({...request(2), expectedVersion: 0}).ok, false);
  });

hm("caller-supplied fields are accepted",
  'if (typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) return undefined;',
  'if (typeof key !== "string") return undefined;',
  (api, t) => {
    const f = fixture(t, api);
    assert.equal(f.s.reserve({...request(), usedPages: 0}).ok, false);
  });

hm("ledger digest is not verified",
  'if (row.id !== 1 || typeof row.body !== "string" || hash(row.body) !== row.digest) return {k3: -1};',
  'if (row.id !== 1 || typeof row.body !== "string") return {k3: -1};',
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.rewrite(l => { l.allocations[0].state = 1; }, false);
    assert.equal(f.s.cancel(tuple()).ok, false);
  });

hm("stored page charges are not verified",
  'a.chargedPages !== g.allocationLifecyclePages(a.bytes, l.pageSize)',
  'false',
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.rewrite(l => { l.allocations[0].chargedPages = 2; });
    assert.equal(f.s.snapshot().ok, false);
  });

hm("released pages remain charged",
  "if (a.state !== 5) {\n      usedPages += a.chargedPages;",
  "if (true) {\n      usedPages += a.chargedPages;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    assert.equal(f.s.release(tuple()).k3, 1);
    assert.equal(f.s.snapshot().usedPages, 0);
  });

hm("quarantined pages are not reported",
  "if (a.state === 4) quarantinedPages += a.chargedPages;",
  "if (false) quarantinedPages += a.chargedPages;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    assert.equal(f.s.quarantine(tuple()).k3, 1);
    assert.equal(f.s.snapshot().quarantinedPages, 1);
  });

hm("outstanding allocation history is ignored",
  "if (a.state !== 5) outstanding += 1;",
  "if (false) outstanding += 1;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    assert.equal(f.s.reserve(request(1, 1, 2)).ok, false);
  });

hm("worker binding mismatch is ignored",
  "else if (value !== frame[key]) {\n        binding = -1;",
  "else if (false) {\n        binding = -1;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.hook = (m, frame) => reply(frame, {ownerId: 2});
    assert.equal(f.s.release(tuple()).ok, false);
  });

hm("missing worker binding is treated as verified",
  "binding = g.allocationLifecycleEvidenceK3(binding, 0);",
  "binding = g.allocationLifecycleEvidenceK3(binding, 1);",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.hook = (m, frame) => { const r = reply(frame); delete r.protocol; return r; };
    assert.equal(f.s.release(tuple()).ok, false);
  });

hm("worker exception is treated as success",
  "const evidence = called.ok ? workerEvidence(g, called.value, frame, finish) : 0;",
  "const evidence = called.ok ? workerEvidence(g, called.value, frame, finish) : 1;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.hook = () => { throw new Error("worker died"); };
    assert.equal(f.s.release(tuple()).ok, false);
    assert.equal(f.raw().allocations[0].state, 4);
  });

hm("completion authority is ignored",
  "const combined = g.allocationLifecycleEvidenceK3(auth, evidence);",
  "const combined = evidence;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.auth = op => op.operation.endsWith("-complete") ? -1 : 1;
    assert.equal(f.s.release(tuple()).ok, false);
    f.auth = () => 1;
    assert.equal(f.raw().allocations[0].state, 4);
  });

hm("failed worker operation refunds the allocation",
  'const saved = change(g, l, a, 9, 1, 1, reason);',
  'a.state = 5;\n      const saved = saveLedger(db, l) ? {ok: true} : {ok: false};',
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    f.hook = (m, frame) => reply(frame, {wipe: -1});
    f.s.release(tuple());
    assert.equal(f.raw().allocations[0].state, 4);
    assert.equal(f.s.snapshot().usedPages, 1);
  });

hm("restart leaves outstanding allocations active",
  "const next = initialGate.allocationLifecycleRestart(a.state, read.k3);",
  "const next = initialGate.allocationLifecycleRestart(a.state, read.k3) === -1 ? -1 : a.state;",
  (api, t) => {
    const f = fixture(t, api);
    f.live();
    const r = f.open({mode: "restart"});
    assert.equal(r.ok, true);
    assert.equal(f.raw().allocations[0].state, 4);
  });

hm("restart does not advance the epoch",
  "l.epoch += 1;",
  "l.epoch += 0;",
  (api, t) => {
    const f = fixture(t, api);
    const r = f.open({mode: "restart"});
    assert.equal(r.epoch, 2);
    assert.equal(f.s.reserve(request()).ok, false);
  });

hm("superseded session remains active",
  'if (l.epoch !== epoch) return fail(-1, "session-superseded");',
  'if (false) return fail(-1, "session-superseded");',
  (api, t) => {
    const f = fixture(t, api);
    assert.equal(f.open({mode: "restart"}).ok, true);
    assert.equal(f.s.snapshot().ok, false);
  });

hm("reopening accepts a different configuration",
  'if (l[key] !== o[key]) return abort(fail(-1, "ledger-configuration-mismatch"));',
  'if (false) return abort(fail(-1, "ledger-configuration-mismatch"));',
  (api, t) => {
    const f = fixture(t, api);
    assert.equal(f.open({mode: "attach", ceilingPages: 8}).ok, false);
  });

hm("opening ignores authority",
  'const admitted = permission(o.mode, {epoch});',
  'const admitted = 1;',
  (api, t) => {
    const f = fixture(t, api);
    f.auth = () => -1;
    assert.equal(f.open({mode: "restart"}).ok, false);
    assert.equal(f.raw().epoch, 1);
  });

hm("storage failure does not fence the session",
  'fenced = true;\n      return fail(0, "storage-unavailable");',
  'fenced = false;\n      return fail(0, "storage-unavailable");',
  (api, t) => {
    const f = fixture(t, api);
    const db = new DatabaseSync(f.dbPath);
    db.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON lifecycle BEGIN SELECT RAISE(ABORT, 'injected'); END;");
    assert.equal(f.s.reserve(request()).ok, false);
    db.exec("DROP TRIGGER fail_write");
    db.close();
    assert.equal(f.s.reserve(request()).reason, "session-fenced");
  });

hm("reentrant operations are allowed",
  'if (busy) return fail(-1, "reentrant-operation");\n      busy = true;',
  'if (false) return fail(-1, "reentrant-operation");\n      busy = true;',
  (api, t) => {
    const f = fixture(t, api);
    f.s.reserve(request());
    let nested;
    f.hook = () => { nested = f.s.reserve(request(2)); return undefined; };
    f.s.commit(tuple());
    assert.equal(nested.ok, false);
  });

hm("closed session remains usable",
  'if (closed) return fail(-1, "closed");\n      if (fenced)',
  'if (false) return fail(-1, "closed");\n    if (fenced)',
  (api, t) => {
    const f = fixture(t, api);
    f.s.close();
    assert.equal(f.s.reserve(request()).reason, "closed");
  });

hm("inspection ignores authority",
  'if (auth !== 1) return abort(fail(auth, "authority-refused"));',
  'if (false) return abort(fail(auth, "authority-refused"));',
  (api, t) => {
    const f = fixture(t, api);
    f.auth = () => 0;
    assert.equal(f.s.snapshot().ok, false);
  });


const O = "host/owner.mjs";
const keys = "owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good = [1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
function ownerRequest() {
  const data = Object.fromEntries(keys.map((k, i) => [k, good[i]]).filter(([k]) => !k.startsWith("expected")));
  const {chunk, used, ceiling, active, chunks, ...rest} = data;
  return {...rest, bytes: chunk};
}
const ownerAcl = {owner: 1, allocation: 4, generation: 2, op: 0, grant: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, effectAuth: 1};
const profile = () => ({page: 4096, cap: 8192, applicable: 8192, outside: 0, slots: 2, measured: 1, expires: Date.now() + 30000});

function ownerFixture(t, api) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-owner-lifecycle-mutant-"));
  const f = {dir, ledger: path.join(dir, "ledger"), close: []};
  f.port = api.createAccessPort(f.ledger, profile(), 0);
  f.close.push(() => f.port.close());
  f.owner = api.createOwner(path.join(dir, "journal"), 1, 4, 2, f.port);
  f.close.unshift(() => f.owner.close());
  f.charges = () => {
    const db = new DatabaseSync(f.ledger, {readOnly: true});
    try { return db.prepare("SELECT state FROM charges").all().map(r => r.state); }
    finally { db.close(); }
  };
  t.after(() => {
    for (const c of f.close) { try { c(); } catch {} }
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3});
  });
  return f;
}

// Deny one lifecycle decision in both the baseline and mutant by injecting a
// controlled gate result. The baseline must withhold; the mutant bypasses it.
function ownerGateMutant(name, functionName, denied, check, mutation) {
  const inject = [
    "function allocationLifecycleCall(name,...args){",
    "function allocationLifecycleCall(name,...args){\n if(name===" + JSON.stringify(functionName) + ")return " + denied + ";",
  ];
  hostMutants.push({name, file: O, changes: [mutation], common: [inject], check});
}
ownerGateMutant("owner reservation ignores lifecycle gate", "allocationLifecycleTransitionK3", -1,
  (api, t) => {
    const f = ownerFixture(t, api);
    assert.notEqual(f.port.decide(f.owner, ownerRequest(), ownerAcl).exit, 1);
    assert.deepEqual(f.charges(), []);
  },
  ["if(lifecycle!==1){decision=lifecycle===-1?-1:0;return false;}", "if(false){decision=-1;return false;}"]);

ownerGateMutant("owner transition ignores lifecycle gate", "allocationLifecycleOwnerNext", -1,
  (api, t) => {
    const f = ownerFixture(t, api);
    const first = f.port.decide(f.owner, ownerRequest(), ownerAcl);
    assert.equal(first.exit, 1);
    assert.notEqual(f.port.cancel(first.ticket).exit, 1);
    assert.deepEqual(f.charges(), [1]);
  },
  ['if(allocationLifecycleCall("allocationLifecycleOwnerNext",from,to,proof)!==1)return false;',
   'if(false)return false;']);

ownerGateMutant("owner restart ignores lifecycle gate", "allocationLifecycleRestart", 1,
  (api, t) => {
    const f = ownerFixture(t, api);
    assert.equal(f.port.decide(f.owner, ownerRequest(), ownerAcl).exit, 1);
    f.owner.close();
    f.port.close();
    const next = api.createAccessPort(f.ledger, profile(), 1);
    f.close.push(() => next.close());
    assert.notEqual(next.inspect().exit, 1);
  },
  ["if(next!==4&&next!==5)return abort(-1);", "if(false)return abort(-1);"]);

hm("owner-opened lifecycle ignores the owner port",
  "return allocationLifecycleCall(\"allocationLifecycleEvidenceK3\",caller,strictK3(admitted.value));",
  "return caller;",
  async (api, t) => {
    const f = ownerFixture(t, api);
    const base = await load(H);
    const g = fixture(t, base);
    const owned = await api.openOwnerAllocationLifecycle(f.port, g.options({dbPath: path.join(g.dir, "owned.sqlite")}));
    assert.equal(owned.ok, true);
    g.sessions.push(owned);
    f.owner.close();
    f.port.close();
    assert.equal(owned.reserve(request()).ok, false);
  }, O);

hm("governed lifecycle ignores ACL refusal",
  "return loaded.gate.allocationLifecycleEvidenceK3(canAccessK3(id, accessorFlow), acl);",
  "return loaded.gate.allocationLifecycleEvidenceK3(canAccessK3(id, accessorFlow), 1);",
  async (api, t) => {
    const base = await load(H);
    const f = fixture(t, base);
    const memory = api.createGovernedMemory();
    const tag = memory.register("flow.bob", "protected", "Secret");
    const options = f.options({dbPath: path.join(f.dir, "governed.sqlite")});
    delete options.authorize;
    const s = await memory.openAllocations(tag.id, "flow.bob", options, () => ({}));
    if (s.ok) f.sessions.push(s);
    assert.equal(s.ok, false);
  }, "host/governed-memory.mjs");

const U = "host/unified-allocation-ownership.mjs";
function unifiedFixture(t, api) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-unified-lifecycle-mutant-"));
  const u = api.openUnifiedAllocationOwner({dbPath: path.join(dir, "u.sqlite"), epoch: 1, pageSize: 4096, ceilingPages: 2, maxSlots: 2});
  assert.equal(u.ok, true);
  t.after(() => { u.close(); fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3}); });
  assert.equal(u.reserve(request()).k3, 1);
  return u;
}
const unifiedReply = frame => ({
  workerAlive: 1, workerExitCode: 0, crashConfirmed: 0,
  workerEpoch: frame.epoch, workerAllocationId: frame.allocationId,
  workerGeneration: frame.generation, workerBoundEvidence: 1,
});

hm("unified binding starts without recording intent",
  "if (!updateAllocationChecked(db, { ...row, worker_bound: 2 }, UAO_STATE.RESERVED)) {",
  "if (!updateAllocationChecked(db, { ...row, worker_bound: 0 }, UAO_STATE.RESERVED)) {",
  (api, t) => {
    const u = unifiedFixture(t, api);
    let seen;
    u.bindWorker(tuple(), {bind(frame) { seen = u.inspectAllocation(1, 1, 1).workerBound; return unifiedReply(frame); }});
    assert.equal(seen, 2);
  }, U);

hm("unified cancellation ignores the lifecycle gate",
  "if (lifecycleCancel !== 1) {",
  "if (false) {",
  (api, t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-unified-cancel-mutant-"));
    const dbPath = path.join(dir, "u.sqlite");
    const u = api.openUnifiedAllocationOwner({dbPath, epoch: 1, pageSize: 4096, ceilingPages: 2, maxSlots: 2});
    t.after(() => { u.close(); fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3}); });
    assert.equal(u.reserve(request()).k3, 1);
    const db = new DatabaseSync(dbPath);
    db.exec("CREATE TRIGGER stop_bind BEFORE UPDATE ON allocations WHEN NEW.state = 2 BEGIN SELECT RAISE(ABORT, 'interrupted'); END;");
    db.close();
    assert.equal(u.bindWorker(tuple(), {bind: unifiedReply}).ok, false);
    assert.equal(u.cancelUntouched({...tuple(), untouchedProof: 1}).ok, false);
    assert.equal(u.snapshot().usedPages, 1);
  }, U);

hm("unified binding ignores an existing binding intent",
  "const untouched = row && row.worker_bound === 0 ? 1 : -1;",
  "const untouched = 1;",
  (api, t) => {
    const u = unifiedFixture(t, api);
    let nested = 0;
    let inner;
    u.bindWorker(tuple(), {
      bind(frame) {
        nested++;
        if (nested === 1) inner = u.bindWorker(tuple(), {bind() { nested++; throw new Error("nested"); }});
        return unifiedReply(frame);
      },
    });
    assert.equal(nested, 1);
    assert.equal(inner.ok, false);
  }, U);

const P = [
  ["evidence accepts unknown", "allocationLifecycleEvidenceK3", "if left != 1 { return 0 }", "if left != 1 { return 1 }", g => assert.equal(g.allocationLifecycleEvidenceK3(0, 1), 0)],
  ["evidence loses denial", "allocationLifecycleEvidenceK3", "if right == -1 { return -1 }", "if right == -1 { return 0 }", g => assert.equal(g.allocationLifecycleEvidenceK3(1, -1), -1)],
  ["page rounding drops remainder", "allocationLifecyclePages", "return whole + 1", "return whole", g => assert.equal(g.allocationLifecyclePages(4097, 4096), 2)],
  ["invalid page size accepted", "allocationLifecyclePages", "&& pageSize != 67108864 { return -1 }", "&& pageSize != 67108864 && pageSize != 4097 { return -1 }", g => assert.equal(g.allocationLifecyclePages(1, 4097), -1)],
  ["reservation exceeds page ceiling", "allocationLifecycleReserveK3", "if pages > ceilingPages - usedPages { return -1 }", "if pages > ceilingPages { return -1 }", g => assert.equal(g.allocationLifecycleReserveK3(8192, 4096, 1, 2, 1, 4, 1, 0, 1, 0), -1)],
  ["reservation exceeds slot ceiling", "allocationLifecycleReserveK3", "if activeSlots >= maxSlots { return -1 }", "if activeSlots > maxSlots { return -1 }", g => assert.equal(g.allocationLifecycleReserveK3(1, 4096, 1, 4, 2, 2, 2, 0, 1, 0), -1)],
  ["reservation reuses generation", "allocationLifecycleReserveK3", "if generation <= previousGeneration { return -1 }", "if generation < previousGeneration { return -1 }", g => assert.equal(g.allocationLifecycleReserveK3(1, 4096, 0, 4, 0, 2, 1, 1, 1, 0), -1)],
  ["reservation overlaps outstanding allocation", "allocationLifecycleReserveK3", "if outstanding != 0 { return -1 }", "if outstanding > 1 { return -1 }", g => assert.equal(g.allocationLifecycleReserveK3(1, 4096, 1, 4, 1, 2, 1, 1, 2, 1), -1)],
  ["state guard accepts any state", "allocationLifecycleFrom", "if state == expected { return next }", "if state != -99 { return next }", g => assert.equal(g.allocationLifecycleNext(2, 0), -1)],
  ["quarantined allocation can be quarantined again", "allocationLifecycleQuarantine", "    7 => return 4\n", "    7 => return 4\n    4 => return 4\n", g => assert.equal(g.allocationLifecycleQuarantine(4), -1)],
  ["release skips wiping", "allocationLifecycleNext", "7 => return allocationLifecycleFrom(state, 3, 5)", "7 => return allocationLifecycleFrom(state, 2, 5)", g => assert.equal(g.allocationLifecycleNext(7, 2), -1)],
  ["binding skips durable binding state", "allocationLifecycleNext", "2 => return allocationLifecycleFrom(state, 1, 6)", "2 => return allocationLifecycleFrom(state, 1, 2)", g => assert.equal(g.allocationLifecycleNext(2, 1), 6)],
  ["use allowed before commitment", "allocationLifecycleNext", "4 => return allocationLifecycleFrom(state, 2, 7)", "4 => return allocationLifecycleFrom(state, 1, 7)", g => assert.equal(g.allocationLifecycleNext(4, 1), -1)],
  ["transition ignores requested destination", "allocationLifecycleTransitionK3", "if destination != next { return -1 }", "if destination == -99 { return -1 }", g => assert.equal(g.allocationLifecycleTransitionK3(2, 1, 5, 1, 1, 1, 1), -1)],
  ["transition ignores proof", "allocationLifecycleTransitionK3", "allocationLifecycleEvidenceK3(permission, proof)", "allocationLifecycleEvidenceK3(permission, 1)", g => assert.equal(g.allocationLifecycleTransitionK3(2, 1, 6, 1, 1, 1, 0), 0)],
  ["transition ignores integrity", "allocationLifecycleTransitionK3", "allocationLifecycleEvidenceK3(integrity, binding)", "allocationLifecycleEvidenceK3(1, binding)", g => assert.equal(g.allocationLifecycleTransitionK3(2, 1, 6, -1, 1, 1, 1), -1)],
  ["binding ignores generation", "allocationLifecycleBindK3", "if generation != expectedGeneration { return -1 }", "if generation == -99 { return -1 }", g => assert.equal(g.allocationLifecycleBindK3(1, 1, 2, 1, 1, 1), -1)],
  ["binding ignores epoch", "allocationLifecycleBindK3", "if epoch != expectedEpoch { return -1 }", "if epoch == -99 { return -1 }", g => assert.equal(g.allocationLifecycleBindK3(2, 1, 1, 1, 1, 1), -1)],
  ["release ignores wipe verification", "allocationLifecycleWorkerK3", "allocationLifecycleEvidenceK3(wipe, readBack)", "allocationLifecycleEvidenceK3(1, 1)", g => assert.equal(g.allocationLifecycleWorkerK3(1, 1, 0, 1, 1, 1, 7), 0)],
  ["release ignores unmap verification", "allocationLifecycleWorkerK3", "allocationLifecycleEvidenceK3(unmapped, closed)", "allocationLifecycleEvidenceK3(1, 1)", g => assert.equal(g.allocationLifecycleWorkerK3(1, 1, 1, 1, 0, 1, 7), 0)],
  ["restart refunds interrupted binding", "allocationLifecycleRestart", "    6 => return 4", "    6 => return 5", g => assert.equal(g.allocationLifecycleRestart(6, 1), 4)],
  ["restart ignores integrity", "allocationLifecycleRestart", "if integrity != 1 { return -1 }", "if integrity == -99 { return -1 }", g => assert.equal(g.allocationLifecycleRestart(1, 0), -1)],
  ["owner transition ignores proof", "allocationLifecycleOwnerNext", "2 => return allocationLifecycleTransitionK3(10, state, destination, 1, 1, 1, proof)", "2 => return allocationLifecycleTransitionK3(10, state, destination, 1, 1, 1, 1)", g => assert.equal(g.allocationLifecycleOwnerNext(1, 2, 0), 0)],
  ["owner release refunds live allocation", "allocationLifecycleOwnerReleaseK3", "    _ => return -1", "    2 => return 1\n    _ => return -1", g => assert.equal(g.allocationLifecycleOwnerReleaseK3(2, 1), -1)],
];

function scoped(source, flow, before, after) {
  const start = source.indexOf("pure flow " + flow + "(");
  assert.notEqual(start, -1, flow);
  const end = source.indexOf("\npure flow ", start + 1);
  const stop = end === -1 ? source.length : end;
  return source.slice(0, start) + replaceOnce(source.slice(start, stop), before, after) + source.slice(stop);
}

test("allocation lifecycle host mutants are all killed", async t => {
  let killed = 0;
  const survived = [];
  for (const m of hostMutants) {
    const common = m.common ?? [];
    const baseline = await load(m.file, common);
    await m.check(baseline, t);
    const mutant = await load(m.file, [...common, ...m.changes]);
    try {
      await m.check(mutant, t);
      survived.push(m.name);
    } catch (error) {
      if (error?.code === "ERR_ASSERTION") killed++;
      else throw new Error("mutant caused a non-assertion error: " + m.name, {cause: error});
    }
  }
  t.diagnostic("host mutants killed: " + killed + "/" + hostMutants.length);
  for (const name of survived) t.diagnostic("SURVIVED: " + name);
  assert.deepEqual(survived, []);
});

test("allocation lifecycle .fungi policy mutants are all killed", async t => {
  const source = read("src/allocation-lifecycle-gate.fungi");
  const baseline = await compile(source, "allocation-lifecycle-gate.fungi");
  let killed = 0;
  const survived = [];
  for (const [name, flow, before, after, check] of P) {
    check(baseline.exports);
    const changed = scoped(source, flow, before, after);
    const compiled = await compile(changed, "allocation-lifecycle-mutant.fungi");
    assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(compiled.wasm)).length, 0);
    try {
      check(compiled.exports);
      survived.push(name);
    } catch (error) {
      if (error?.code === "ERR_ASSERTION") killed++;
      else throw error;
    }
  }
  t.diagnostic("policy mutants killed: " + killed + "/" + P.length);
  for (const name of survived) t.diagnostic("SURVIVED: " + name);
  assert.deepEqual(survived, []);
});
