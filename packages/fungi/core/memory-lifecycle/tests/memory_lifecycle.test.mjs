import assert from "node:assert/strict";
import { verifyK3Mutants } from "../../tests/k3-verdicts.mjs";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC_PATH = path.join(ROOT, "src", "memory_lifecycle.fungi");
const WASM_PATH = path.join(ROOT, "wasm", "memory_lifecycle.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(SRC_PATH, "utf8");

const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;
const BOUNDARY = [0, 1, -1, 2, -2, -128, 2147483647, -2147483648];
const HAPPY = {
  classV: ALLOW,
  generationV: ALLOW,
  staleV: ALLOW,
  stuckV: ALLOW,
  leaseV: ALLOW,
  expiryV: ALLOW,
  custodyV: ALLOW,
  retentionV: ALLOW,
  resetV: ALLOW,
  eraseV: ALLOW,
  aliasV: ALLOW,
  restartV: ALLOW,
  cancelRequested: 0,
  workerActive: 0,
  evidenceComplete: ALLOW,
};

function evidenceOk(v) {
  return v === 0 || v === 1;
}

function domainOk(v) {
  return v === -1 || v === 0 || v === 1;
}

function flagOk(v) {
  return v === 0 || v === 1;
}

function refAnd(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  if (a === DENY || b === DENY) return DENY;
  if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
  return ALLOW;
}

function fresh(evidence) {
  return evidenceOk(evidence) && evidence === ALLOW;
}

function refClass(token, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (token === 1) return ALLOW;
  if (token === 2 || token === 3 || token === 4 || token === 5) return DENY;
  return UNKNOWN;
}

function refGeneration(generation, maxGeneration, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (generation < 1 || maxGeneration < 1) return UNKNOWN;
  if (generation >= maxGeneration) return DENY;
  return ALLOW;
}

function refStale(handleGeneration, slotGeneration, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (handleGeneration < 1 || slotGeneration < 1) return UNKNOWN;
  if (handleGeneration < slotGeneration) return DENY;
  if (handleGeneration > slotGeneration) return DENY;
  return ALLOW;
}

function refStuck(stuckBytes, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (stuckBytes < 0) return UNKNOWN;
  if (stuckBytes > 0) return DENY;
  return ALLOW;
}

function refLease(liveLeaseCount, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (liveLeaseCount < 0) return UNKNOWN;
  if (liveLeaseCount >= 1) return DENY;
  return ALLOW;
}

function refExpiry(nowTicks, deadlineTicks, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (nowTicks < 0 || deadlineTicks < 0) return UNKNOWN;
  if (nowTicks >= deadlineTicks) return DENY;
  return ALLOW;
}

function refCancel(cancelRequested, workerActive) {
  if (!flagOk(cancelRequested) || !flagOk(workerActive)) return UNKNOWN;
  if (cancelRequested === 1 || workerActive === 1) return DENY;
  return ALLOW;
}

function refRestart(releaseState) {
  if (releaseState > 1 || releaseState < -1) return UNKNOWN;
  if (releaseState === 0) return UNKNOWN;
  if (releaseState === -1) return DENY;
  return ALLOW;
}

function refCustody(copyTracked, copyBytes, maxCopyBytes, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (copyBytes < 1 || maxCopyBytes < 1) return UNKNOWN;
  if (copyTracked > 1 || copyTracked < 0) return UNKNOWN;
  if (copyTracked === 0) return DENY;
  if (copyBytes > maxCopyBytes) return DENY;
  return ALLOW;
}

function refRetention(retainedBytes, retainedHandles, maxBytes, maxHandles, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (retainedBytes < 0 || retainedHandles < 0 || maxBytes < 1 || maxHandles < 1) return UNKNOWN;
  if (retainedBytes > maxBytes) return DENY;
  if (retainedHandles > maxHandles) return DENY;
  return ALLOW;
}

function refFlagDeny(flag, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (flag > 1 || flag < 0) return UNKNOWN;
  if (flag === 1) return DENY;
  return ALLOW;
}

function refErase(eraseProven, evidence) {
  if (!fresh(evidence)) return UNKNOWN;
  if (eraseProven > 1 || eraseProven < 0) return UNKNOWN;
  if (eraseProven === 0) return DENY;
  return ALLOW;
}

function callAdmit(exp, over) {
  const a = { ...HAPPY, ...over };
  return exp.k3LifeAdmit(
    a.classV, a.generationV, a.staleV, a.stuckV, a.leaseV, a.expiryV,
    a.custodyV, a.retentionV, a.resetV, a.eraseV, a.aliasV, a.restartV,
    a.cancelRequested, a.workerActive, a.evidenceComplete,
    a.consumedV ?? ALLOW, a.quarantineV ?? ALLOW,
  );
}

function refAdmit(over) {
  const a = { ...HAPPY, ...over };
  const verdicts = [
    a.consumedV ?? ALLOW, a.quarantineV ?? ALLOW,
    a.classV, a.generationV, a.staleV, a.stuckV, a.leaseV, a.expiryV,
    a.custodyV, a.retentionV, a.resetV, a.eraseV, a.aliasV, a.restartV,
  ];
  if (verdicts.some((v) => !domainOk(v))) return UNKNOWN;
  if (!flagOk(a.cancelRequested) || !flagOk(a.workerActive)) return UNKNOWN;
  if (!evidenceOk(a.evidenceComplete)) return UNKNOWN;
  let joined = refCancel(a.cancelRequested, a.workerActive);
  for (const v of verdicts) joined = refAnd(joined, v);
  if (a.evidenceComplete === 0) return refAnd(UNKNOWN, joined);
  return joined;
}

function compileModule(src) {
  const parsed = L.parseProgram(src, "memory_lifecycle.fungi", { requireVersionHeader: true });
  const parseErrs = (parsed.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, parseErrs.map((e) => e.message).join("; "));
  const tc = L.checkTypes(parsed.ast);
  const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(tcErrs.length, 0, tcErrs.map((e) => e.message).join("; "));
  const ovf = L.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
  assert.equal((ovf.diagnostics ?? []).length, 0, JSON.stringify(ovf.diagnostics));
  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  const fxErrs = (fx.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(fxErrs.length, 0, fxErrs.map((e) => e.message).join("; "));
  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true));
  return L.assembleWAT(wat);
}

describe("memory_lifecycle.wasm manifest and rebuild", () => {
  it("matches build-manifest.json SHA-256 hashes", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    for (const [rel, meta] of Object.entries(manifest.artifacts)) {
      const buf = fs.readFileSync(path.join(ROOT, rel));
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      assert.equal(buf.length, meta.bytes, `byte length mismatch for ${rel}`);
      assert.equal(hash, meta.sha256, `SHA-256 mismatch for ${rel}`);
    }
  });

  it("rebuilds byte-identical wasm", async () => {
    const asm = await compileModule(FUNGI_SRC);
    assert.equal(asm.valid, true);
    assert.equal(Buffer.from(asm.wasm).equals(wasmBytes), true);
  });
});

it("composes consumed-handle and quarantine evidence independently", () => {
  let checked = 0;
  let allowed = 0;
  for (const consumedV of BOUNDARY)
    for (const quarantineV of BOUNDARY)
      for (const classV of BOUNDARY)
        for (const evidenceComplete of BOUNDARY)
          for (const flags of [
            { cancelRequested: 0, workerActive: 0 },
            { cancelRequested: 1, workerActive: 1 },
            { cancelRequested: 2, workerActive: 0 },
            { cancelRequested: 0, workerActive: 2 },
          ]) {
            const input = { consumedV, quarantineV, classV, evidenceComplete, ...flags };
            const actual = callAdmit(ex, input);
            assert.equal(actual, refAdmit(input), JSON.stringify(input));
            if (actual === ALLOW) allowed++;
            checked++;
          }
  assert.equal(checked, 16384);
  assert.equal(allowed, 1);
});

it("bounds consumed handles and quarantined bytes independently", () => {
  let checked = 0;
  for (const amount of BOUNDARY)
    for (const limit of BOUNDARY)
      for (const evidence of BOUNDARY) {
        const expected = evidence !== ALLOW || amount < 0 || limit < 0
          ? UNKNOWN
          : amount > limit ? DENY : ALLOW;
        assert.equal(ex.k3LifeM18Consumed(amount, limit, evidence), expected);
        assert.equal(ex.k3LifeM19Quarantine(amount, limit, evidence), expected);
        checked++;
      }
  assert.equal(checked, 512);
});

it("maps each named lifecycle obligation to its independent behaviour", () => {
  const identity = (observed, expected, evidence) => {
    if (observed <= 0 || expected <= 0) return DENY;
    return refStale(observed, expected, evidence);
  };
  const capacity = (amount, limit, evidence) => {
    if (!fresh(evidence) || amount < 0 || limit < 0) return UNKNOWN;
    return amount > limit ? DENY : ALLOW;
  };
  const cases = [
    ["M01Cleanup", 2, (done, evidence) => {
      if (!fresh(evidence)) return UNKNOWN;
      if (done === 0) return DENY;
      return done === 1 ? ALLOW : UNKNOWN;
    }],
    ["M02Ownership", 2, refClass],
    ["M03Generation", 2, (generation, evidence) => refGeneration(generation, 2147483646, evidence)],
    ["M04WipeOrder", 3, (wipe, release, evidence) => {
      if (!fresh(evidence) || wipe < 0 || release < 0) return UNKNOWN;
      return wipe < release ? ALLOW : DENY;
    }],
    ["M05Custody", 4, refCustody],
    ["M06Stale", 3, refStale],
    ["M07Stuck", 2, refStuck],
    ["M08Retention", 5, refRetention],
    ["M09Lease", 2, refLease],
    ["M10Expiry", 3, refExpiry],
    ["M11Cancel", 2, refCancel],
    ["M12Restart", 1, refRestart],
    ["M13Reset", 2, refFlagDeny],
    ["M14Erase", 2, refErase],
    ["M15Alias", 2, refFlagDeny],
    ["M16Epoch", 3, identity],
    ["M17Allocation", 3, identity],
    ["M18Consumed", 3, capacity],
    ["M19Quarantine", 3, capacity],
    ["M20Complete", 1, evidence => evidence === 1 ? ALLOW : UNKNOWN],
  ];
  const values = [...BOUNDARY, 2147483646];
  let checked = 0;
  for (const [name, arity, reference] of cases) {
    const fn = ex["k3Life" + name];
    assert.equal(typeof fn, "function", name);
    assert.equal(fn.length, arity, name);
    function visit(args) {
      if (args.length === arity) {
        assert.equal(fn(...args), reference(...args), name + " " + JSON.stringify(args));
        checked++;
        return;
      }
      for (const value of values) visit([...args, value]);
    }
    visit([]);
  }
  assert.equal(cases.length, 20);
  assert.equal(checked, cases.reduce((sum, [, arity]) => sum + values.length ** arity, 0));
});

describe("lifecycle gates", () => {
  it("admits only the live class and withholds the other four", () => {
    assert.equal(ex.k3LifeClass(1, 1), ALLOW);
    assert.equal(ex.k3LifeClass(2, 1), DENY);
    assert.equal(ex.k3LifeClass(3, 1), DENY);
    assert.equal(ex.k3LifeClass(4, 1), DENY);
    assert.equal(ex.k3LifeClass(5, 1), DENY);
    assert.equal(ex.k3LifeClass(1, 0), UNKNOWN);
    assert.equal(ex.k3LifeClass(0, 1), UNKNOWN);
    assert.equal(ex.k3LifeClass(-128, 1), UNKNOWN);
  });

  it("refuses generation exhaustion without wrapping", () => {
    assert.equal(ex.k3LifeGeneration(1, 4, 1), ALLOW);
    assert.equal(ex.k3LifeGeneration(4, 4, 1), DENY);
    assert.equal(ex.k3LifeGeneration(2147483647, 2147483647, 1), DENY);
    assert.equal(ex.k3LifeGeneration(1, 4, 0), UNKNOWN);
    assert.equal(ex.k3LifeGeneration(0, 4, 1), UNKNOWN);
  });

  it("refuses a stale generation across reuse and missing evidence stays UNKNOWN", () => {
    assert.equal(ex.k3LifeStale(2, 2, 1), ALLOW);
    assert.equal(ex.k3LifeStale(1, 2, 1), DENY);
    assert.equal(ex.k3LifeStale(3, 2, 1), DENY);
    assert.equal(ex.k3LifeStale(1, 2, 0), UNKNOWN);
    assert.equal(ex.k3LifeStale(-128, 2, 1), UNKNOWN);
  });

  it("quarantines stuck bytes and refuses a concurrent lease", () => {
    assert.equal(ex.k3LifeStuck(0, 1), ALLOW);
    assert.equal(ex.k3LifeStuck(1, 1), DENY);
    assert.equal(ex.k3LifeStuck(-1, 1), UNKNOWN);
    assert.equal(ex.k3LifeLease(0, 1), ALLOW);
    assert.equal(ex.k3LifeLease(1, 1), DENY);
    assert.equal(ex.k3LifeLease(2, 1), DENY);
    assert.equal(ex.k3LifeLease(0, 0), UNKNOWN);
  });

  it("expires a lease at the exact deadline", () => {
    assert.equal(ex.k3LifeExpiry(4, 5, 1), ALLOW);
    assert.equal(ex.k3LifeExpiry(5, 5, 1), DENY);
    assert.equal(ex.k3LifeExpiry(6, 5, 1), DENY);
    assert.equal(ex.k3LifeExpiry(0, 0, 1), DENY);
    assert.equal(ex.k3LifeExpiry(-1, 5, 1), UNKNOWN);
  });

  it("withholds cancel and an active worker", () => {
    assert.equal(ex.k3LifeCancel(0, 0), ALLOW);
    assert.equal(ex.k3LifeCancel(1, 0), DENY);
    assert.equal(ex.k3LifeCancel(0, 1), DENY);
    assert.equal(ex.k3LifeCancel(2, 0), UNKNOWN);
    assert.equal(ex.k3LifeCancel(0, -128), UNKNOWN);
  });

  it("restarts only after a proven release", () => {
    assert.equal(ex.k3LifeRestart(1), ALLOW);
    assert.equal(ex.k3LifeRestart(0), UNKNOWN);
    assert.equal(ex.k3LifeRestart(-1), DENY);
    assert.equal(ex.k3LifeRestart(2), UNKNOWN);
    assert.equal(ex.k3LifeRestart(-128), UNKNOWN);
  });

  it("tracks a bounded consumer copy and bounds retained handles", () => {
    assert.equal(ex.k3LifeCustody(1, 4, 10, 1), ALLOW);
    assert.equal(ex.k3LifeCustody(0, 4, 10, 1), DENY);
    assert.equal(ex.k3LifeCustody(1, 11, 10, 1), DENY);
    assert.equal(ex.k3LifeCustody(1, 4, 10, 0), UNKNOWN);
    assert.equal(ex.k3LifeRetention(10, 2, 10, 2, 1), ALLOW);
    assert.equal(ex.k3LifeRetention(11, 0, 10, 2, 1), DENY);
    assert.equal(ex.k3LifeRetention(0, 3, 10, 2, 1), DENY);
    assert.equal(ex.k3LifeRetention(0, 0, 10, 2, 0), UNKNOWN);
  });

  it("encodes the named hostile vectors", () => {
    assert.equal(ex.k3LifeReset(0, 1), ALLOW);
    assert.equal(ex.k3LifeReset(1, 1), DENY);
    assert.equal(ex.k3LifeReset(1, 0), UNKNOWN);
    assert.equal(ex.k3LifeErase(1, 1), ALLOW);
    assert.equal(ex.k3LifeErase(0, 1), DENY);
    assert.equal(ex.k3LifeErase(0, 0), UNKNOWN);
    assert.equal(ex.k3LifeAlias(0, 1), ALLOW);
    assert.equal(ex.k3LifeAlias(1, 1), DENY);
    assert.equal(ex.k3LifeAlias(1, 0), UNKNOWN);
  });
});

describe("composed admission", () => {
  it("allows only the decided happy path and lets in-domain DENY dominate UNKNOWN", () => {
    assert.equal(callAdmit(ex, {}), ALLOW);
    assert.equal(callAdmit(ex, { classV: DENY, generationV: UNKNOWN }), DENY);
    assert.equal(callAdmit(ex, { classV: UNKNOWN, generationV: UNKNOWN }), UNKNOWN);
    assert.equal(callAdmit(ex, { classV: DENY, evidenceComplete: 0 }), DENY);
    assert.equal(callAdmit(ex, { evidenceComplete: 0 }), UNKNOWN);
    assert.equal(refAdmit({}), ALLOW);
  });

  it("keeps an out-of-domain input UNKNOWN beside a DENY sibling", () => {
    const probes = [
      { classV: 2, leaseV: DENY },
      { generationV: 2, leaseV: DENY },
      { staleV: -128, leaseV: DENY },
      { stuckV: 2, leaseV: DENY },
      { leaseV: 2, classV: DENY },
      { expiryV: 2, classV: DENY },
      { custodyV: -128, classV: DENY },
      { retentionV: 2, classV: DENY },
      { resetV: 2, classV: DENY },
      { eraseV: 2, classV: DENY },
      { aliasV: -128, classV: DENY },
      { restartV: 2, classV: DENY },
      { cancelRequested: 2, classV: DENY },
      { workerActive: -128, classV: DENY },
      { evidenceComplete: 2 },
      { evidenceComplete: -128, classV: DENY },
    ];
    for (const over of probes) {
      const got = callAdmit(ex, over);
      assert.equal(got, UNKNOWN, JSON.stringify(over));
      assert.equal(got, refAdmit(over));
    }
    assert.equal(ex.k3LifeAnd(DENY, UNKNOWN), DENY);
    assert.equal(ex.k3LifeAnd(-128, ALLOW), UNKNOWN);
    assert.equal(ex.k3LifeAnd(2, ALLOW), UNKNOWN);
  });
});

describe("adversarial boundary grid", () => {
  it("locks the small gates", () => {
    let generationAllows = 0;
    let staleAllows = 0;
    let expiryAllows = 0;
    let cancelAllows = 0;
    let stuckAllows = 0;
    let leaseAllows = 0;
    let classAllows = 0;
    let resetAllows = 0;
    let eraseAllows = 0;
    let aliasAllows = 0;
    let restartAllows = 0;
    for (const a of BOUNDARY) {
      for (const b of BOUNDARY) {
        for (const evidence of BOUNDARY) {
          const generation = ex.k3LifeGeneration(a, b, evidence);
          assert.equal(generation, refGeneration(a, b, evidence));
          if (generation === ALLOW) generationAllows += 1;
          const stale = ex.k3LifeStale(a, b, evidence);
          assert.equal(stale, refStale(a, b, evidence));
          if (stale === ALLOW) staleAllows += 1;
          const expiry = ex.k3LifeExpiry(a, b, evidence);
          assert.equal(expiry, refExpiry(a, b, evidence));
          if (expiry === ALLOW) expiryAllows += 1;
        }
        const cancel = ex.k3LifeCancel(a, b);
        assert.equal(cancel, refCancel(a, b));
        assert.ok(cancel === ALLOW || cancel === UNKNOWN || cancel === DENY);
        if (cancel === ALLOW) cancelAllows += 1;
      }
      for (const evidence of BOUNDARY) {
        const stuck = ex.k3LifeStuck(a, evidence);
        assert.equal(stuck, refStuck(a, evidence));
        if (stuck === ALLOW) stuckAllows += 1;
        const lease = ex.k3LifeLease(a, evidence);
        assert.equal(lease, refLease(a, evidence));
        if (lease === ALLOW) leaseAllows += 1;
        const klass = ex.k3LifeClass(a, evidence);
        assert.equal(klass, refClass(a, evidence));
        if (klass === ALLOW) classAllows += 1;
        const reset = ex.k3LifeReset(a, evidence);
        assert.equal(reset, refFlagDeny(a, evidence));
        if (reset === ALLOW) resetAllows += 1;
        const erase = ex.k3LifeErase(a, evidence);
        assert.equal(erase, refErase(a, evidence));
        if (erase === ALLOW) eraseAllows += 1;
        const alias = ex.k3LifeAlias(a, evidence);
        assert.equal(alias, refFlagDeny(a, evidence));
        if (alias === ALLOW) aliasAllows += 1;
      }
      const restart = ex.k3LifeRestart(a);
      assert.equal(restart, refRestart(a));
      if (restart === ALLOW) restartAllows += 1;
    }
    assert.equal(generationAllows, 3);
    assert.equal(staleAllows, 3);
    assert.equal(expiryAllows, 6);
    assert.equal(cancelAllows, 1);
    assert.equal(stuckAllows, 1);
    assert.equal(leaseAllows, 1);
    assert.equal(classAllows, 1);
    assert.equal(resetAllows, 1);
    assert.equal(eraseAllows, 1);
    assert.equal(aliasAllows, 1);
    assert.equal(restartAllows, 1);
  });

  it("locks the custody and retention grids", () => {
    let custodyAllows = 0;
    let retentionAllows = 0;
    for (const tracked of BOUNDARY) {
      for (const bytes of BOUNDARY) {
        for (const maxBytes of BOUNDARY) {
          for (const evidence of BOUNDARY) {
            const got = ex.k3LifeCustody(tracked, bytes, maxBytes, evidence);
            assert.equal(got, refCustody(tracked, bytes, maxBytes, evidence));
            assert.ok(got === ALLOW || got === UNKNOWN || got === DENY);
            if (got === ALLOW) custodyAllows += 1;
          }
        }
      }
    }
    for (const bytes of BOUNDARY) {
      for (const handles of BOUNDARY) {
        for (const maxBytes of BOUNDARY) {
          for (const maxHandles of BOUNDARY) {
            for (const evidence of BOUNDARY) {
              const got = ex.k3LifeRetention(bytes, handles, maxBytes, maxHandles, evidence);
              assert.equal(got, refRetention(bytes, handles, maxBytes, maxHandles, evidence));
              if (got === ALLOW) retentionAllows += 1;
            }
          }
        }
      }
    }
    assert.equal(custodyAllows, 6);
    assert.ok(retentionAllows > 0);
    assert.equal(ex.k3LifeRetention(0, 0, 1, 1, 1), ALLOW);
  });

  it("locks admission, including out-of-domain beside DENY", () => {
    const quad = [-1, 0, 1, 2];
    let allows = 0;
    let checked = 0;
    for (const classV of quad) {
      for (const generationV of quad) {
        for (const staleV of quad) {
          for (const stuckV of quad) {
            for (const leaseV of quad) {
              for (const expiryV of quad) {
                for (const custodyV of quad) {
                  for (const evidenceComplete of [0, 1, 2, -128]) {
                    const over = { classV, generationV, staleV, stuckV, leaseV, expiryV, custodyV, evidenceComplete };
                    const got = callAdmit(ex, over);
                    assert.equal(got, refAdmit(over));
                    assert.ok(got === ALLOW || got === UNKNOWN || got === DENY);
                    if (got === ALLOW) allows += 1;
                    checked += 1;
                  }
                }
              }
            }
          }
        }
      }
    }
    assert.equal(checked, 65536);
    assert.equal(allows, 1);

    let secondAllows = 0;
    for (const retentionV of quad) {
      for (const resetV of quad) {
        for (const eraseV of quad) {
          for (const aliasV of quad) {
            for (const restartV of quad) {
              for (const evidenceComplete of [0, 1, 2, -128]) {
                const over = { retentionV, resetV, eraseV, aliasV, restartV, evidenceComplete };
                const got = callAdmit(ex, over);
                assert.equal(got, refAdmit(over));
                if (got === ALLOW) secondAllows += 1;
              }
            }
          }
        }
      }
    }
    assert.equal(secondAllows, 1);

    for (const cancelRequested of BOUNDARY) {
      for (const workerActive of BOUNDARY) {
        const besideDeny = callAdmit(ex, { classV: DENY, cancelRequested, workerActive });
        assert.equal(besideDeny, refAdmit({ classV: DENY, cancelRequested, workerActive }));
        if (cancelRequested !== 0 && cancelRequested !== 1) assert.equal(besideDeny, UNKNOWN);
        if (workerActive !== 0 && workerActive !== 1) assert.equal(besideDeny, UNKNOWN);
        const clear = callAdmit(ex, { cancelRequested, workerActive });
        assert.equal(clear, refAdmit({ cancelRequested, workerActive }));
      }
    }
  });
});

async function mutatedExports(src) {
  const asm = await compileModule(src);
  assert.equal(asm.valid, true);
  assert.equal((asm.diagnostics ?? []).length, 0);
  const mutated = await WebAssembly.instantiate(asm.wasm, {});
  return mutated.instance.exports;
}

describe("anti-vacuity mutants", () => {
  const mutants = [
    {
      name: "drop the RD-2379 arena-reset refusal",
      find: "if refRetained == 1 { return -1 }",
      replace: "if refRetained == 3 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeReset(1, 1), DENY),
    },
    {
      name: "drop the RD-2389 stale-generation refusal",
      find: "if handleGeneration < slotGeneration { return -1 }",
      replace: "if handleGeneration < 0 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeStale(1, 2, 1), DENY),
    },
    {
      name: "drop the RD-2577 erase-on-free refusal",
      find: "if eraseProven == 0 { return -1 }",
      replace: "if eraseProven == 3 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeErase(0, 1), DENY),
    },
    {
      name: "drop the RD-2588 alias-expiry refusal",
      find: "if aliasExpired == 1 { return -1 }",
      replace: "if aliasExpired == 3 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeAlias(1, 1), DENY),
    },
    {
      name: "drop the retention byte bound",
      find: "if retainedBytes > maxBytes { return -1 }",
      replace: "if retainedBytes < 0 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeRetention(11, 0, 10, 2, 1), DENY),
    },
    {
      name: "drop the retention handle bound",
      find: "if retainedHandles > maxHandles { return -1 }",
      replace: "if retainedHandles < 0 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeRetention(0, 3, 10, 2, 1), DENY),
    },
    {
      name: "drop the custody tracking check",
      find: "if copyTracked == 0 { return -1 }",
      replace: "if copyTracked == 3 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeCustody(0, 4, 10, 1), DENY),
    },
    {
      name: "drop lease expiry at the exact deadline",
      find: "if nowTicks >= deadlineTicks { return -1 }",
      replace: "if nowTicks > deadlineTicks { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeExpiry(5, 5, 1), DENY),
    },
    {
      name: "drop cancel withholding",
      find: "if cancelRequested == 1 { return -1 }",
      replace: "if cancelRequested == 3 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeCancel(1, 0), DENY),
    },
    {
      name: "drop active-worker withholding",
      find: "if workerActive == 1 { return -1 }",
      replace: "if workerActive == 3 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeCancel(0, 1), DENY),
    },
    {
      name: "drop uncertain-release withholding",
      find: "if releaseState == 0 { return 0 }",
      replace: "if releaseState == 3 { return 0 }",
      probe: (exp, compare) => compare(exp.k3LifeRestart(0), UNKNOWN),
    },
    {
      name: "drop generation exhaustion refusal",
      find: "if generation >= maxGeneration { return -1 }",
      replace: "if generation > maxGeneration { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeGeneration(4, 4, 1), DENY),
    },
    {
      name: "drop stuck-byte quarantine",
      find: "if stuckBytes > 0 { return -1 }",
      replace: "if stuckBytes < 0 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeStuck(1, 1), DENY),
    },
    {
      name: "drop concurrent lease refusal",
      find: "if liveLeaseCount >= 1 { return -1 }",
      replace: "if liveLeaseCount > 2147483647 { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeLease(1, 1), DENY),
    },
    {
      name: "replace Kleene AND with OR",
      find: "let joined: Int = k3LifeAnd(k3LifeAnd(left, mid), k3LifeAnd(right, k3LifeAnd(cancelV, retained)))",
      replace: "let joined: Int = k3LifeOr(k3LifeOr(left, mid), k3LifeOr(right, k3LifeOr(cancelV, retained)))",
      probe: (exp, compare) => compare(callAdmit(exp, { classV: DENY, generationV: UNKNOWN }), DENY),
    },
    {
      name: "widen K3 domain bounds so 2 and wire -128 are in domain",
      find: "if v > 1 { return 0 }\n  if v < -1 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < -128 { return 0 }",
      probe: (exp, compare) => compare(exp.k3LifeAnd(-128, ALLOW), UNKNOWN),
    },
    {
      name: "widen evidence bounds so 2 counts as fresh evidence",
      find: "if v > 1 { return 0 }\n  if v < 0 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < 0 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { evidenceComplete: 2 }), UNKNOWN),
    },
    {
      name: "widen cancel flags so 2 and wire -128 are quiet",
      find: "if v == 0 { return 1 }\n  if v == 1 { return 1 }",
      replace: "if v == 0 { return 1 }\n  if v == 1 { return 1 }\n  if v == 2 { return 1 }\n  if v == -128 { return 1 }",
      probe: (exp, compare) => compare(exp.k3LifeCancel(2, 0), UNKNOWN),
    },
    {
      name: "drop the admit class domain check",
      find: "if k3LifeDomainOk(classV) != 1 { return 0 }",
      replace: "if classV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { classV: 2, leaseV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit generation domain check",
      find: "if k3LifeDomainOk(generationV) != 1 { return 0 }",
      replace: "if generationV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { generationV: 2, leaseV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit stale domain check",
      find: "if k3LifeDomainOk(staleV) != 1 { return 0 }",
      replace: "if staleV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { staleV: -128, leaseV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit stuck domain check",
      find: "if k3LifeDomainOk(stuckV) != 1 { return 0 }",
      replace: "if stuckV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { stuckV: 2, leaseV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit lease domain check",
      find: "if k3LifeDomainOk(leaseV) != 1 { return 0 }",
      replace: "if leaseV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { leaseV: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit expiry domain check",
      find: "if k3LifeDomainOk(expiryV) != 1 { return 0 }",
      replace: "if expiryV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { expiryV: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit custody domain check",
      find: "if k3LifeDomainOk(custodyV) != 1 { return 0 }",
      replace: "if custodyV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { custodyV: -128, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit retention domain check",
      find: "if k3LifeDomainOk(retentionV) != 1 { return 0 }",
      replace: "if retentionV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { retentionV: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit reset domain check",
      find: "if k3LifeDomainOk(resetV) != 1 { return 0 }",
      replace: "if resetV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { resetV: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit erase domain check",
      find: "if k3LifeDomainOk(eraseV) != 1 { return 0 }",
      replace: "if eraseV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { eraseV: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit alias domain check",
      find: "if k3LifeDomainOk(aliasV) != 1 { return 0 }",
      replace: "if aliasV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { aliasV: -128, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit restart domain check",
      find: "if k3LifeDomainOk(restartV) != 1 { return 0 }",
      replace: "if restartV == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { restartV: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit cancel upper bound",
      find: "if cancelRequested > 1 { return 0 }",
      replace: "if cancelRequested == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { cancelRequested: 2, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit worker lower bound",
      find: "if workerActive < 0 { return 0 }",
      replace: "if workerActive == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { workerActive: -128, classV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit evidence domain check",
      find: "if k3LifeEvidenceOk(evidenceComplete) != 1 { return 0 }",
      replace: "if evidenceComplete == 3 { return 0 }",
      probe: (exp, compare) => compare(callAdmit(exp, { evidenceComplete: 2 }), UNKNOWN),
    },
    {
      name: "omit consumed-handle evidence from admission",
      find: "let retained: Int = k3LifeAnd(consumedV, quarantineV)",
      replace: "let retained: Int = quarantineV",
      probe: (exp, compare) => compare(callAdmit(exp, { consumedV: DENY }), DENY),
    },
    {
      name: "omit quarantine evidence from admission",
      find: "let retained: Int = k3LifeAnd(consumedV, quarantineV)",
      replace: "let retained: Int = consumedV",
      probe: (exp, compare) => compare(callAdmit(exp, { quarantineV: DENY }), DENY),
    },
    {
      name: "shift the named generation ceiling",
      find: "return k3LifeGeneration(generation, 2147483646, evidence)",
      replace: "return k3LifeGeneration(generation, 2147483647, evidence)",
      probe: (exp, compare) => compare(exp.k3LifeM03Generation(2147483646, 1), DENY),
    },
    {
      name: "allow equal wipe and release ticks",
      find: "if wipeTick >= releaseTick { return -1 }",
      replace: "if wipeTick > releaseTick { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeM04WipeOrder(2, 2, 1), DENY),
    },
    {
      name: "reject the exact consumed-handle limit",
      find: "if consumedHandles > handleLimit { return -1 }",
      replace: "if consumedHandles >= handleLimit { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeM18Consumed(3, 3, 1), ALLOW),
    },
    {
      name: "reject the exact quarantine limit",
      find: "if quarantineBytes > quarantineLimit { return -1 }",
      replace: "if quarantineBytes >= quarantineLimit { return -1 }",
      probe: (exp, compare) => compare(exp.k3LifeM19Quarantine(3, 3, 1), ALLOW),
    },
  ];

  return verifyK3Mutants(mutants, 39, FUNGI_SRC, ex, mutatedExports);
});
