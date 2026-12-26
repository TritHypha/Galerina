// Slice 14: durable ownership from reservation through use to release.
// Every state change is decided by the pinned zero-import .fungi/WASM gate.
// A restart quarantines all outstanding allocations and retains their charges.
import {createHash} from "node:crypto";
import {closeSync, lstatSync, openSync, readFileSync} from "node:fs";
import {isAbsolute} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {isProxy} from "node:util/types";

export const ALLOCATION_STATE = Object.freeze({
  RESERVED: 1, LIVE: 2, WIPING: 3, QUARANTINED: 4,
  RELEASED: 5, BINDING: 6, USING: 7,
});
export const ALLOCATION_LIFECYCLE_PIN = Object.freeze({
  size: 1946,
  sha256: "89a3071f27402bc4860928e71b7787506404d36e9b684d3e631ecf6a7dfdc37d",
  imports: 0,
});
const SCHEMA = "galerina.allocation-lifecycle.v1";
const PROTOCOL = "galerina-allocation-lifecycle-v1";
const hash = value => createHash("sha256").update(value).digest("hex");
const int = v => typeof v === "number" && Number.isSafeInteger(v) && !Object.is(v, -0) && v >= -2147483648 && v <= 2147483647;
const pos = v => int(v) && v >= 1;
const k3 = v => v === 1 ? 1 : v === -1 ? -1 : 0;
const fail = (evidence, reason, extra = {}) => Object.freeze({ok: false, k3: evidence === -1 ? -1 : 0, reason, ...extra});

function observe(operation) {
  try {
    return {ok: true, value: operation()};
  } catch {
    return {ok: false};
  }
}

function dataObject(value, required, optional = []) {
  if (!value || typeof value !== "object" || isProxy(value) || Array.isArray(value)) return undefined;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const keys = Reflect.ownKeys(value);
  const copy = Object.create(null);
  for (const key of keys) {
    if (typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) return undefined;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return undefined;
    copy[key] = d.value;
  }
  for (const key of required) {
    if (!Object.hasOwn(copy, key)) return undefined;
  }
  return copy;
}

export function loadAllocationLifecycleGate() {
  const url = new URL("../wasm/allocation_lifecycle_gate.wasm", import.meta.url);
  const loaded = observe(() => {
    const st = lstatSync(url);
    if (!st.isFile() || st.size !== ALLOCATION_LIFECYCLE_PIN.size) return {k3: -1};
    const bytes = readFileSync(url);
    if (bytes.length !== ALLOCATION_LIFECYCLE_PIN.size || hash(bytes) !== ALLOCATION_LIFECYCLE_PIN.sha256) return {k3: -1};
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return {k3: -1};
    return {k3: 1, gate: new WebAssembly.Instance(module).exports};
  });
  if (!loaded.ok) return {k3: 0};
  return loaded.value;
}

function totals(ledger) {
  let usedPages = 0;
  let quarantinedPages = 0;
  let activeSlots = 0;
  for (const a of ledger.allocations) {
    if (a.state !== 5) {
      usedPages += a.chargedPages;
      activeSlots += 1;
      if (a.state === 4) quarantinedPages += a.chargedPages;
    }
  }
  return {usedPages, quarantinedPages, activeSlots};
}

function history(ledger, allocationId) {
  let previousGeneration = 0;
  let outstanding = 0;
  for (const a of ledger.allocations) {
    if (a.allocationId === allocationId) {
      if (a.generation > previousGeneration) previousGeneration = a.generation;
      if (a.state !== 5) outstanding += 1;
    }
  }
  return {previousGeneration, outstanding};
}

const CONFIG = ["epoch", "ownerId", "pageSize", "ceilingPages", "maxSlots"];
const TUPLE = ["epoch", "allocationId", "generation"];

function validConfig(c, g) {
  return pos(c.epoch) && pos(c.ownerId) && g.allocationLifecyclePages(1, c.pageSize) === 1 &&
    pos(c.ceilingPages) && c.ceilingPages <= 65536 && pos(c.maxSlots) && c.maxSlots <= 4096;
}

function readLedger(db, g) {
  const rows = db.prepare("SELECT id, body, digest FROM lifecycle").all();
  if (rows.length !== 1) return {k3: -1};
  const row = rows[0];
  if (row.id !== 1 || typeof row.body !== "string" || hash(row.body) !== row.digest) return {k3: -1};
  const parsed = observe(() => JSON.parse(row.body));
  if (!parsed.ok) return {k3: -1};
  const l = parsed.value;
  if (!l || typeof l !== "object" || l.schema !== SCHEMA || !validConfig(l, g) ||
      !int(l.version) || l.version < 0 || !Array.isArray(l.allocations) || l.allocations.length > 4096 ||
      JSON.stringify(l) !== row.body) return {k3: -1};
  for (let i = 0; i < l.allocations.length; i += 1) {
    const a = l.allocations[i];
    if (!a || typeof a !== "object" || !pos(a.epoch) || a.epoch > l.epoch || !pos(a.allocationId) ||
        !pos(a.generation) || !int(a.state) || a.state < 1 || a.state > 7 ||
        typeof a.reason !== "string" || !int(a.bytes) ||
        a.chargedPages !== g.allocationLifecyclePages(a.bytes, l.pageSize) || a.chargedPages < 1) return {k3: -1};
    for (let j = 0; j < i; j += 1) {
      const b = l.allocations[j];
      if (b.allocationId === a.allocationId && (b.generation >= a.generation || b.state !== 5)) return {k3: -1};
    }
    if (a.epoch !== l.epoch && a.state !== 4 && a.state !== 5) return {k3: -1};
  }
  const t = totals(l);
  if (t.usedPages > l.ceilingPages || t.activeSlots > l.maxSlots) return {k3: -1};
  return {k3: 1, ledger: l};
}

function saveLedger(db, ledger) {
  if (ledger.version >= 2147483647) return false;
  ledger.version += 1;
  const body = JSON.stringify(ledger);
  return db.prepare("UPDATE lifecycle SET body = ?, digest = ? WHERE id = 1").run(body, hash(body)).changes === 1;
}

function field(reply, key) {
  const d = Object.getOwnPropertyDescriptor(reply, key);
  if (!d || !Object.hasOwn(d, "value")) return undefined;
  return d.value;
}

function workerEvidence(g, raw, frame, operation) {
  const result = observe(() => {
    if (!raw || typeof raw !== "object" || isProxy(raw)) return 0;
    let binding = 1;
    for (const key of ["protocol", "op", "epoch", "ownerId", "allocationId", "generation", "chargedPages", "pageSize"]) {
      const value = field(raw, key);
      if (value === undefined) {
        binding = g.allocationLifecycleEvidenceK3(binding, 0);
      } else if (value !== frame[key]) {
        binding = -1;
      }
    }
    const tuple = g.allocationLifecycleBindK3(
      int(field(raw, "epoch")) ? field(raw, "epoch") : 0,
      int(field(raw, "allocationId")) ? field(raw, "allocationId") : 0,
      int(field(raw, "generation")) ? field(raw, "generation") : 0,
      frame.epoch, frame.allocationId, frame.generation,
    );
    // Missing tuple fields remain unknown; conflicting fields are already denied above.
    if (tuple === -1 && ["epoch", "allocationId", "generation"].every(key => field(raw, key) !== undefined)) binding = -1;
    const alive = k3(field(raw, "alive"));
    return g.allocationLifecycleWorkerK3(
      alive, binding,
      k3(field(raw, "wipe")), k3(field(raw, "readBack")),
      k3(field(raw, "unmapped")), k3(field(raw, "closed")),
      operation,
    );
  });
  return result.ok ? k3(result.value) : 0;
}

export function openAllocationLifecycle(options) {
  const captured = observe(() => dataObject(options, ["dbPath", "mode", ...CONFIG, "authorize", "worker"]));
  if (!captured.ok || !captured.value) return fail(-1, "invalid-options");
  const o = captured.value;
  const loaded = loadAllocationLifecycleGate();
  if (loaded.k3 !== 1) return fail(loaded.k3, "lifecycle-gate-unavailable");
  const initialGate = loaded.gate;
  if (typeof o.dbPath !== "string" || !isAbsolute(o.dbPath) || !["create", "attach", "restart"].includes(o.mode) ||
      !validConfig(o, initialGate) || typeof o.authorize !== "function" || isProxy(o.authorize) ||
      !o.worker || typeof o.worker !== "object" || isProxy(o.worker)) return fail(-1, "invalid-options");
  const worker = o.worker;
  const authorize = o.authorize;
  const dbPath = o.dbPath;
  let epoch = o.epoch;

  function permission(operation, tuple) {
    const r = observe(() => authorize(Object.freeze({operation, ownerId: o.ownerId, ...tuple})));
    return r.ok ? k3(r.value) : 0;
  }

  let db;
  let closed = false;
  let fenced = false;
  let busy = false;

  function transaction(work) {
    let began = false;
    try {
      db.exec("BEGIN IMMEDIATE");
      began = true;
      const result = work();
      if (result.commit === true) db.exec("COMMIT");
      else db.exec("ROLLBACK");
      began = false;
      return result.value;
    } catch {
      if (began) observe(() => db.exec("ROLLBACK"));
      fenced = true;
      return fail(0, "storage-unavailable");
    }
  }
  const abort = value => ({commit: false, value});

  const opened = observe(() => {
    if (o.mode === "create") {
      const admitted = permission("create", {epoch});
      if (admitted !== 1) return fail(admitted, "authority-refused");
      const fd = openSync(dbPath, "wx", 0o600);
      closeSync(fd);
    }
    const st = lstatSync(dbPath);
    if (!st.isFile() || st.nlink !== 1) return fail(-1, "invalid-ledger-file");
    db = new DatabaseSync(dbPath, {timeout: 5000});
    db.exec("PRAGMA trusted_schema = OFF; PRAGMA synchronous = FULL;");
    if (o.mode === "create") {
      db.exec("PRAGMA journal_mode = WAL;");
      return transaction(() => {
        db.exec("CREATE TABLE lifecycle (id INTEGER PRIMARY KEY CHECK(id = 1), body TEXT NOT NULL, digest TEXT NOT NULL) STRICT;");
        const ledger = {
          schema: SCHEMA, epoch, ownerId: o.ownerId, pageSize: o.pageSize,
          ceilingPages: o.ceilingPages, maxSlots: o.maxSlots, version: 0, allocations: [],
        };
        const body = JSON.stringify(ledger);
        db.prepare("INSERT INTO lifecycle VALUES (1, ?, ?)").run(body, hash(body));
        return {commit: true, value: Object.freeze({ok: true, k3: 1})};
      });
    }
    return transaction(() => {
      const read = readLedger(db, initialGate);
      if (read.k3 !== 1) return abort(fail(read.k3, "ledger-integrity-failed"));
      const l = read.ledger;
      for (const key of CONFIG) {
        if (l[key] !== o[key]) return abort(fail(-1, "ledger-configuration-mismatch"));
      }
      const admitted = permission(o.mode, {epoch});
      if (admitted !== 1) return abort(fail(admitted, "authority-refused"));
      if (o.mode === "restart") {
        if (l.epoch >= 2147483647) return abort(fail(-1, "epoch-exhausted"));
        for (const a of l.allocations) {
          const next = initialGate.allocationLifecycleRestart(a.state, read.k3);
          if (next === -1) return abort(fail(-1, "restart-state-invalid"));
          if (next !== a.state) {
            a.state = next;
            a.reason = "restart-quarantine";
          }
        }
        l.epoch += 1;
        if (!saveLedger(db, l)) return abort(fail(-1, "ledger-version-exhausted"));
        epoch = l.epoch;
      }
      return {commit: true, value: Object.freeze({ok: true, k3: 1})};
    });
  });
  if (!opened.ok || !opened.value.ok) {
    if (db) observe(() => db.close());
    return opened.ok ? opened.value : fail(0, "ledger-open-unavailable");
  }

  function current(g) {
    const read = readLedger(db, g);
    if (read.k3 !== 1) return fail(read.k3, "ledger-integrity-failed");
    const l = read.ledger;
    if (l.epoch !== epoch) return fail(-1, "session-superseded");
    for (const key of CONFIG) {
      if (key !== "epoch" && l[key] !== o[key]) return fail(-1, "ledger-configuration-mismatch");
    }
    return {ok: true, ledger: l};
  }

  function guarded(fn) {
    return (...args) => {
      if (closed) return fail(-1, "closed");
      if (fenced) return fail(0, "session-fenced");
      if (busy) return fail(-1, "reentrant-operation");
      busy = true;
      try {
        const fresh = loadAllocationLifecycleGate();
        if (fresh.k3 !== 1) return fail(fresh.k3, "lifecycle-gate-unavailable");
        return fn(fresh.gate, ...args);
      } catch {
        fenced = true;
        return fail(0, "operation-unavailable");
      } finally {
        busy = false;
      }
    };
  }

  function request(raw, reserve = false) {
    const r = observe(() => dataObject(raw, reserve ? [...TUPLE, "bytes"] : TUPLE, reserve ? ["expectedVersion"] : []));
    if (!r.ok || !r.value) return undefined;
    const q = r.value;
    if (!TUPLE.every(key => pos(q[key]))) return undefined;
    if (reserve && !pos(q.bytes)) return undefined;
    if (Object.hasOwn(q, "expectedVersion") && (!int(q.expectedVersion) || q.expectedVersion < 0)) return undefined;
    return q;
  }

  function tupleOf(a) {
    return {epoch: a.epoch, allocationId: a.allocationId, generation: a.generation};
  }

  function locate(g, l, q) {
    const a = l.allocations.find(x => x.epoch === q.epoch && x.allocationId === q.allocationId && x.generation === q.generation);
    if (!a) return {error: fail(-1, "allocation-not-reserved")};
    const binding = g.allocationLifecycleBindK3(q.epoch, q.allocationId, q.generation, l.epoch, a.allocationId, a.generation);
    if (binding !== 1) return {error: fail(binding, "allocation-binding-refused")};
    return {a, binding};
  }

  function receipt(l, a) {
    return Object.freeze({
      ok: true, k3: 1, ...tupleOf(a), state: a.state, bytes: a.bytes,
      chargedPages: a.chargedPages, usedPages: totals(l).usedPages, version: l.version,
    });
  }

  function change(g, l, a, operation, auth, proof, reason = "") {
    const destination = g.allocationLifecycleNext(operation, a.state);
    const binding = g.allocationLifecycleBindK3(a.epoch, a.allocationId, a.generation, l.epoch, a.allocationId, a.generation);
    const verdict = g.allocationLifecycleTransitionK3(operation, a.state, destination, 1, auth, binding, proof);
    if (verdict !== 1) return fail(verdict, "transition-refused", {state: a.state});
    a.state = destination;
    a.reason = reason;
    if (!saveLedger(db, l)) return fail(-1, "ledger-version-exhausted");
    return receipt(l, a);
  }

  function commitResult(value) {
    return {commit: value.ok === true, value};
  }

  const reserve = guarded((g, raw) => {
    const q = request(raw, true);
    if (!q) return fail(-1, "invalid-request");
    return transaction(() => {
      const c = current(g);
      if (!c.ok) return abort(c);
      const l = c.ledger;
      if (q.epoch !== l.epoch) return abort(fail(-1, "allocation-binding-refused"));
      if (Object.hasOwn(q, "expectedVersion") && q.expectedVersion !== l.version) return abort(fail(-1, "stale-ledger-version"));
      const auth = permission("reserve", tupleOf(q));
      const t = totals(l);
      const h = history(l, q.allocationId);
      const capacity = g.allocationLifecycleReserveK3(
        q.bytes, l.pageSize, t.usedPages, l.ceilingPages, t.activeSlots, l.maxSlots,
        l.allocations.length, h.previousGeneration, q.generation, h.outstanding,
      );
      const verdict = g.allocationLifecycleTransitionK3(1, 0, 1, 1, auth, 1, k3(capacity));
      if (verdict !== 1) return abort(fail(verdict, "reservation-refused"));
      const a = {
        epoch: q.epoch, allocationId: q.allocationId, generation: q.generation,
        bytes: q.bytes, chargedPages: g.allocationLifecyclePages(q.bytes, l.pageSize),
        state: 1, reason: "",
      };
      l.allocations.push(a);
      if (!saveLedger(db, l)) return abort(fail(-1, "ledger-version-exhausted"));
      return commitResult(receipt(l, a));
    });
  });

  function local(g, raw, operation, name) {
    const q = request(raw);
    if (!q) return fail(-1, "invalid-request");
    return transaction(() => {
      const c = current(g);
      if (!c.ok) return abort(c);
      const l = c.ledger;
      const found = locate(g, l, q);
      if (found.error) return abort(found.error);
      const auth = permission(name, tupleOf(found.a));
      return commitResult(change(g, l, found.a, operation, auth, 1, operation === 9 ? "caller-quarantine" : ""));
    });
  }

  function effect(g, raw, begin, finish, name, method) {
    const q = request(raw);
    if (!q) return fail(-1, "invalid-request");
    const started = transaction(() => {
      const c = current(g);
      if (!c.ok) return abort(c);
      const l = c.ledger;
      const found = locate(g, l, q);
      if (found.error) return abort(found.error);
      const auth = permission(name, tupleOf(found.a));
      return commitResult(change(g, l, found.a, begin, auth, 1));
    });
    if (!started.ok) return started;

    const frame = Object.freeze({
      protocol: PROTOCOL, op: name, ...tupleOf(started), ownerId: o.ownerId,
      chargedPages: started.chargedPages, pageSize: o.pageSize,
    });
    const called = observe(() => worker[method](frame));
    const evidence = called.ok ? workerEvidence(g, called.value, frame, finish) : 0;

    return transaction(() => {
      const c = current(g);
      if (!c.ok) return abort(c);
      const l = c.ledger;
      const found = locate(g, l, q);
      if (found.error) return abort(found.error);
      const a = found.a;
      if (a.state !== started.state) return abort(fail(-1, "allocation-state-changed", {state: a.state}));
      const auth = permission(name + "-complete", tupleOf(a));
      const combined = g.allocationLifecycleEvidenceK3(auth, evidence);
      if (combined === 1) {
        return commitResult(change(g, l, a, finish, auth, evidence));
      }
      // Quarantine only withdraws access and retains the charge. It does not
      // require the authority that was lost during the worker operation.
      const quarantined = g.allocationLifecycleRestart(a.state, 1);
      if (quarantined !== 4) return abort(fail(-1, "quarantine-refused"));
      const reason = name + "-failed";
      const saved = change(g, l, a, 9, 1, 1, reason);
      if (!saved.ok) return abort(saved);
      return {
        commit: true,
        value: fail(combined, reason, {state: 4, chargedPages: a.chargedPages, usedPages: totals(l).usedPages}),
      };
    });
  }

  const commit = guarded((g, raw) => effect(g, raw, 2, 3, "commit", "bind"));
  const use = guarded((g, raw) => effect(g, raw, 4, 5, "use", "use"));
  const release = guarded((g, raw) => effect(g, raw, 6, 7, "release", "wipeAndRelease"));
  const cancel = guarded((g, raw) => local(g, raw, 8, "cancel"));
  const quarantine = guarded((g, raw) => local(g, raw, 9, "quarantine"));

  const snapshot = guarded(g => transaction(() => {
    const c = current(g);
    if (!c.ok) return abort(c);
    const l = c.ledger;
    const auth = permission("inspect", {epoch: l.epoch});
    if (auth !== 1) return abort(fail(auth, "authority-refused"));
    return abort(Object.freeze({
      ok: true, k3: 1, epoch: l.epoch, ownerId: l.ownerId, pageSize: l.pageSize,
      ceilingPages: l.ceilingPages, maxSlots: l.maxSlots, version: l.version,
      ...totals(l), allocations: Object.freeze(l.allocations.map(a => Object.freeze({...a}))),
    }));
  }));

  function close() {
    if (closed) return fail(-1, "closed");
    if (busy) return fail(-1, "reentrant-operation");
    closed = true;
    const result = observe(() => db.close());
    if (!result.ok) return fail(0, "close-unavailable");
    // Outstanding allocations remain durably charged until a restart quarantines them.
    return Object.freeze({ok: true, k3: 1});
  }

  return Object.freeze({ok: true, k3: 1, epoch, reserve, commit, use, release, cancel, quarantine, snapshot, close});
}
