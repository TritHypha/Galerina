import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC_PATH = path.join(ROOT, "src", "post_mr30_b5.fungi");
const WASM_PATH = path.join(ROOT, "wasm", "post_mr30_b5.wasm");
const WAT_PATH = path.join(ROOT, "wasm", "post_mr30_b5.wat");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(SRC_PATH, "utf8");
const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;
const CODES = [ALLOW, UNKNOWN, DENY];
const BOUNDARY = [0, 1, -1, 2, -2, 109, 110, 111, 112, 127, 128, -128, -129, 32767, 32768, -32768, -32769, 2147483647, -2147483648];
const QUAD = [-128, -1, 0, 1, 2];
const HAPPY = {
  clockV: ALLOW,
  epochV: ALLOW,
  u64V: ALLOW,
  boundsV: ALLOW,
  cliV: ALLOW,
  opsV: ALLOW,
  narrowV: ALLOW,
  evidenceComplete: ALLOW,
};

function domainOk(v) {
  return v === ALLOW || v === UNKNOWN || v === DENY;
}

function evidenceOk(v) {
  return v === 0 || v === 1;
}

function clockClassOk(v) {
  return v === -1 || v === 0 || v === 1 || v === 2 || v === 3;
}

function closed(v) {
  return v === ALLOW || v === UNKNOWN || v === DENY;
}

function refAnd(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  if (a === DENY || b === DENY) return DENY;
  if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
  return ALLOW;
}

function refOr(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  if (a === ALLOW || b === ALLOW) return ALLOW;
  if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
  return DENY;
}

function refClock(pureToken, clockClass, effectDeclared, evidence) {
  if (!domainOk(pureToken) || !clockClassOk(clockClass) || !domainOk(effectDeclared) || !evidenceOk(evidence)) return UNKNOWN;
  if (pureToken === 0 || effectDeclared === 0 || clockClass === 0) return UNKNOWN;
  if (pureToken === ALLOW && clockClass > 0 && effectDeclared === DENY) {
    if (evidence === 0) return refAnd(UNKNOWN, DENY);
    return DENY;
  }
  if (evidence === 0) return UNKNOWN;
  return ALLOW;
}

function refEpoch(epoch, evidence) {
  if (!evidenceOk(evidence)) return UNKNOWN;
  if (evidence === 0) return UNKNOWN;
  if (epoch === 0 || epoch < 0) return DENY;
  return ALLOW;
}

function refU64(signToken, width, hiFits, evidence) {
  if (!evidenceOk(evidence) || !domainOk(signToken) || !domainOk(hiFits)) return UNKNOWN;
  if (evidence === 0 || signToken === 0 || hiFits === 0 || width === 0 || width !== 64) return UNKNOWN;
  if (signToken === DENY) return DENY;
  if (hiFits === DENY) return DENY;
  return ALLOW;
}

function refBounds(index, length, limit, evidence) {
  if (!evidenceOk(evidence)) return UNKNOWN;
  if (evidence === 0) return UNKNOWN;
  if (index < 0 || length < 0 || limit < 0) return DENY;
  if (index > limit) return DENY;
  if (length > limit - index) return DENY;
  return ALLOW;
}

function refCli(verdict, evidence) {
  if (verdict === -128) return UNKNOWN;
  if (!evidenceOk(evidence)) return UNKNOWN;
  if (evidence === 0) return UNKNOWN;
  if (verdict === 0) return UNKNOWN;
  if (verdict === DENY) return DENY;
  if (verdict === ALLOW) return ALLOW;
  return DENY;
}

function refOps(op, reply, evidence) {
  if (!evidenceOk(evidence)) return UNKNOWN;
  if (evidence === 0) return UNKNOWN;
  if (op < 0 || op > 6) return UNKNOWN;
  if (reply === 110 || reply === 111) return DENY;
  if (reply === 100) return ALLOW;
  return UNKNOWN;
}

function refNarrow(hi, lo, signDecided, evidence) {
  if (!evidenceOk(evidence) || !domainOk(signDecided)) return UNKNOWN;
  if (evidence === 0 || signDecided === 0) return UNKNOWN;
  if (signDecided === ALLOW && hi < 0) return DENY;
  if (signDecided === DENY && hi >= 0) return DENY;
  if (hi === 0) return lo < 0 ? DENY : ALLOW;
  if (hi === -1) return lo >= 0 ? DENY : ALLOW;
  return DENY;
}

function callAdmit(exp, over) {
  const a = { ...HAPPY, ...over };
  return exp.k5Admit(a.clockV, a.epochV, a.u64V, a.boundsV, a.cliV, a.opsV, a.narrowV, a.evidenceComplete);
}

function refAdmit(over) {
  const a = { ...HAPPY, ...over };
  const verdicts = [a.clockV, a.epochV, a.u64V, a.boundsV, a.cliV, a.opsV, a.narrowV];
  if (verdicts.some((v) => !domainOk(v))) return UNKNOWN;
  if (!evidenceOk(a.evidenceComplete)) return UNKNOWN;
  let joined = ALLOW;
  for (const v of verdicts) joined = refAnd(joined, v);
  if (a.evidenceComplete === 0) return refAnd(UNKNOWN, joined);
  return joined;
}

function compileModule(src) {
  const parsed = L.parseProgram(src, "post_mr30_b5.fungi", { requireVersionHeader: true });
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

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

describe("post_mr30_b5.wasm manifest and rebuild", () => {
  it("matches build-manifest.json SHA-256 hashes", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const fungi = fs.readFileSync(SRC_PATH);
    const wat = fs.readFileSync(WAT_PATH);
    assert.equal(fungi.length, manifest.artifacts["src/post_mr30_b5.fungi"].bytes);
    assert.equal(sha256(fungi), manifest.artifacts["src/post_mr30_b5.fungi"].sha256);
    assert.equal(wat.length, manifest.artifacts["wasm/post_mr30_b5.wat"].bytes);
    assert.equal(sha256(wat), manifest.artifacts["wasm/post_mr30_b5.wat"].sha256);
    assert.equal(wasmBytes.length, manifest.artifacts["wasm/post_mr30_b5.wasm"].bytes);
    assert.equal(sha256(wasmBytes), manifest.artifacts["wasm/post_mr30_b5.wasm"].sha256);
    assert.equal(manifest.exports.length, 13);
  });

  it("rebuilds byte-identical wasm", async () => {
    const asm = await compileModule(FUNGI_SRC);
    assert.equal(asm.valid, true);
    assert.equal(Buffer.from(asm.wasm).equals(wasmBytes), true);
  });
});

describe("Kleene helpers", () => {
  it("locks AND and OR on the nine pairs and rejects 2 and wire -128", () => {
    for (const a of CODES) {
      for (const b of CODES) {
        assert.equal(ex.k5And(a, b), refAnd(a, b));
        assert.equal(ex.k5Or(a, b), refOr(a, b));
        assert.ok(closed(ex.k5And(a, b)));
      }
    }
    assert.equal(ex.k5And(DENY, UNKNOWN), DENY);
    assert.equal(ex.k5And(2, DENY), UNKNOWN);
    assert.equal(ex.k5And(-128, ALLOW), UNKNOWN);
    assert.equal(ex.k5DomainOk(2), UNKNOWN);
    assert.equal(ex.k5DomainOk(-128), UNKNOWN);
    assert.equal(ex.k5EvidenceOk(2), UNKNOWN);
    assert.equal(ex.k5EvidenceOk(-128), UNKNOWN);
  });
});

describe("F1 clock gate", () => {
  it("denies a pure clock read without an effect and allows the decided alternatives", () => {
    assert.equal(ex.k5Clock(ALLOW, 1, DENY, ALLOW), DENY);
    assert.equal(ex.k5Clock(ALLOW, 2, DENY, ALLOW), DENY);
    assert.equal(ex.k5Clock(ALLOW, 3, DENY, ALLOW), DENY);
    assert.equal(ex.k5Clock(ALLOW, 1, DENY, UNKNOWN), DENY);
    assert.equal(ex.k5Clock(ALLOW, 1, ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k5Clock(DENY, 1, DENY, ALLOW), ALLOW);
    assert.equal(ex.k5Clock(ALLOW, DENY, DENY, ALLOW), ALLOW);
    assert.equal(ex.k5Clock(UNKNOWN, 1, DENY, ALLOW), UNKNOWN);
    assert.equal(ex.k5Clock(ALLOW, 0, DENY, ALLOW), UNKNOWN);
    assert.equal(ex.k5Clock(ALLOW, 4, DENY, ALLOW), UNKNOWN);
    assert.equal(ex.k5Clock(ALLOW, -128, ALLOW, ALLOW), UNKNOWN);
  });

  it("matches the clock table", () => {
    const pures = [...CODES, 2, -128];
    const classes = [-1, 0, 1, 2, 3, 4, -128];
    const effects = [...CODES, 2, -128];
    const evidences = [0, 1, 2, -128];
    for (const pureToken of pures) {
      for (const clockClass of classes) {
        for (const effectDeclared of effects) {
          for (const evidence of evidences) {
            const got = ex.k5Clock(pureToken, clockClass, effectDeclared, evidence);
            assert.equal(got, refClock(pureToken, clockClass, effectDeclared, evidence));
            assert.ok(closed(got));
          }
        }
      }
    }
  });
});

describe("F2 epoch gate", () => {
  it("refuses epoch 0 and every negative epoch only when evidence is fresh", () => {
    assert.equal(ex.k5Epoch(0, ALLOW), DENY);
    assert.equal(ex.k5Epoch(-1, ALLOW), DENY);
    assert.equal(ex.k5Epoch(-2147483648, ALLOW), DENY);
    assert.equal(ex.k5Epoch(1, ALLOW), ALLOW);
    assert.equal(ex.k5Epoch(2147483647, ALLOW), ALLOW);
    assert.equal(ex.k5Epoch(0, UNKNOWN), UNKNOWN);
    assert.equal(ex.k5Epoch(1, UNKNOWN), UNKNOWN);
    assert.equal(ex.k5Epoch(0, -128), UNKNOWN);
    assert.equal(ex.k5Epoch(0, 2), UNKNOWN);
  });

  it("matches the epoch boundary table", () => {
    for (const epoch of BOUNDARY) {
      for (const evidence of [0, 1, 2, -128]) {
        const got = ex.k5Epoch(epoch, evidence);
        assert.equal(got, refEpoch(epoch, evidence));
        assert.ok(closed(got));
      }
    }
  });
});

describe("F4 unsigned lane", () => {
  it("keeps every hi/lo bit pair when the lane is unsigned and the high half fits", () => {
    for (const hi of BOUNDARY) {
      for (const lo of BOUNDARY) {
        assert.equal(ex.k5U64(hi, lo, ALLOW, 64, ALLOW, ALLOW), ALLOW);
      }
    }
    assert.equal(ex.k5U64(0, 0, DENY, 64, ALLOW, ALLOW), DENY);
    assert.equal(ex.k5U64(-1, -1, DENY, 64, ALLOW, ALLOW), DENY);
    assert.equal(ex.k5U64(0, 0, ALLOW, 64, DENY, ALLOW), DENY);
    assert.equal(ex.k5U64(0, 0, ALLOW, 32, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k5U64(0, 0, ALLOW, 0, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k5U64(0, 0, UNKNOWN, 64, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k5U64(0, 0, ALLOW, 64, ALLOW, UNKNOWN), UNKNOWN);
    assert.equal(ex.k5U64(0, 0, 2, 64, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k5U64(0, 0, -128, 64, ALLOW, ALLOW), UNKNOWN);
  });
});

describe("gap 5.5 bounds", () => {
  it("allows an in-range extent and denies a negative or overflow-prone one", () => {
    assert.equal(ex.k5Bounds(0, 0, 0, ALLOW), ALLOW);
    assert.equal(ex.k5Bounds(1, 2, 3, ALLOW), ALLOW);
    assert.equal(ex.k5Bounds(0, 2147483647, 2147483647, ALLOW), ALLOW);
    assert.equal(ex.k5Bounds(-1, 0, 10, ALLOW), DENY);
    assert.equal(ex.k5Bounds(0, -1, 10, ALLOW), DENY);
    assert.equal(ex.k5Bounds(0, 0, -1, ALLOW), DENY);
    assert.equal(ex.k5Bounds(4, 1, 3, ALLOW), DENY);
    assert.equal(ex.k5Bounds(2, 2, 3, ALLOW), DENY);
    assert.equal(ex.k5Bounds(0, 1, 0, UNKNOWN), UNKNOWN);
    assert.equal(ex.k5Bounds(-2147483648, 1, 10, ALLOW), DENY);
  });

  it("matches the bounds boundary table", () => {
    const sample = [0, 1, -1, 2, -2, 127, 128, -128, 2147483647, -2147483648];
    for (const index of sample) {
      for (const length of sample) {
        for (const limit of sample) {
          for (const evidence of [0, 1, 2, -128]) {
            const got = ex.k5Bounds(index, length, limit, evidence);
            assert.equal(got, refBounds(index, length, limit, evidence));
            assert.ok(closed(got));
          }
        }
      }
    }
  });
});

describe("VOK CLI and ops 0-6", () => {
  it("allows only a canonical ALLOW verdict and quarantines 110 and 111 on every op", () => {
    assert.equal(ex.k5Cli(ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k5Cli(DENY, ALLOW), DENY);
    assert.equal(ex.k5Cli(UNKNOWN, ALLOW), UNKNOWN);
    assert.equal(ex.k5Cli(-128, ALLOW), UNKNOWN);
    assert.equal(ex.k5Cli(2, ALLOW), DENY);
    assert.equal(ex.k5Cli(110, ALLOW), DENY);
    assert.equal(ex.k5Cli(111, ALLOW), DENY);
    assert.equal(ex.k5Cli(ALLOW, UNKNOWN), UNKNOWN);
    for (let op = 0; op <= 6; op++) {
      assert.equal(ex.k5Ops(op, 110, ALLOW), DENY);
      assert.equal(ex.k5Ops(op, 111, ALLOW), DENY);
      assert.equal(ex.k5Ops(op, 100, ALLOW), ALLOW);
    }
    assert.equal(ex.k5Ops(7, 100, ALLOW), UNKNOWN);
    assert.equal(ex.k5Ops(-1, 100, ALLOW), UNKNOWN);
    assert.equal(ex.k5Ops(-128, 100, ALLOW), UNKNOWN);
    assert.equal(ex.k5Ops(0, 106, ALLOW), UNKNOWN);
    assert.equal(ex.k5Ops(0, 110, UNKNOWN), UNKNOWN);
  });

  it("matches the CLI and ops boundary tables", () => {
    for (const verdict of BOUNDARY) {
      for (const evidence of [0, 1, 2, -128]) {
        const got = ex.k5Cli(verdict, evidence);
        assert.equal(got, refCli(verdict, evidence));
        assert.ok(closed(got));
      }
    }
    const replies = [100, 106, 110, 111, 0, 1, -1, 2, -128, 127, 112];
    for (const op of [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, -128]) {
      for (const reply of replies) {
        for (const evidence of [0, 1, 2, -128]) {
          const got = ex.k5Ops(op, reply, evidence);
          assert.equal(got, refOps(op, reply, evidence));
          assert.ok(closed(got));
        }
      }
    }
  });
});

describe("signed narrowing sweep", () => {
  it("denies the three sign-extension disagreements before accepting a pair", () => {
    assert.equal(ex.k5NarrowSigned(0, 1, DENY, ALLOW), DENY);
    assert.equal(ex.k5NarrowSigned(1, -1, DENY, ALLOW), DENY);
    assert.equal(ex.k5NarrowSigned(0, -1, ALLOW, ALLOW), DENY);
    assert.equal(ex.k5NarrowSigned(-1, 0, DENY, ALLOW), DENY);
    assert.equal(ex.k5NarrowSigned(-1, -1, DENY, ALLOW), ALLOW);
    assert.equal(ex.k5NarrowSigned(0, 1, ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k5NarrowSigned(0, 1, UNKNOWN, ALLOW), UNKNOWN);
    assert.equal(ex.k5NarrowSigned(0, -1, ALLOW, UNKNOWN), UNKNOWN);
    assert.equal(ex.k5NarrowSigned(2, 0, ALLOW, ALLOW), DENY);
  });
});

describe("composed admission", () => {
  it("allows only the decided happy path", () => {
    assert.equal(callAdmit(ex, {}), ALLOW);
    assert.equal(callAdmit(ex, { clockV: DENY }), DENY);
    assert.equal(callAdmit(ex, { epochV: UNKNOWN }), UNKNOWN);
    assert.equal(callAdmit(ex, { clockV: DENY, epochV: UNKNOWN }), DENY);
    assert.equal(callAdmit(ex, { evidenceComplete: UNKNOWN }), UNKNOWN);
    assert.equal(callAdmit(ex, { clockV: DENY, evidenceComplete: UNKNOWN }), DENY);
    assert.equal(callAdmit(ex, { narrowV: 2, clockV: DENY }), UNKNOWN);
    assert.equal(callAdmit(ex, { opsV: -128, boundsV: DENY }), UNKNOWN);
  });

  it("locks the admission sample", () => {
    let checked = 0;
    let allows = 0;
    for (const clockV of QUAD) {
      for (const epochV of QUAD) {
        for (const u64V of QUAD) {
          for (const boundsV of QUAD) {
            for (const cliV of QUAD) {
              for (const opsV of QUAD) {
                for (const narrowV of QUAD) {
                  for (const evidenceComplete of [0, 1, 2, -128]) {
                    const over = { clockV, epochV, u64V, boundsV, cliV, opsV, narrowV, evidenceComplete };
                    const got = callAdmit(ex, over);
                    assert.equal(got, refAdmit(over));
                    assert.ok(closed(got));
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
    assert.equal(checked, 312500);
    assert.equal(allows, 1);
  });
});

async function mutatedExports(src) {
  const asm = await compileModule(src);
  assert.equal(asm.valid, true);
  const mutated = await WebAssembly.instantiate(asm.wasm, {});
  return mutated.instance.exports;
}

describe("anti-vacuity mutants", () => {
  const mutants = [
    {
      name: "admit a clock read in a pure flow",
      find: "if evidence == 0 { return k5And(0, -1) }\n        return -1",
      replace: "if evidence == 0 { return k5And(0, -1) }\n        return 1",
      probe: (exp) => {
        assert.equal(exp.k5Clock(ALLOW, 1, DENY, ALLOW), DENY);
        assert.equal(exp.k5Clock(ALLOW, 2, DENY, ALLOW), DENY);
        assert.equal(exp.k5Clock(ALLOW, 3, DENY, ALLOW), DENY);
      },
    },
    {
      name: "admit epoch 0",
      find: "if epoch == 0 { return -1 }",
      replace: "if epoch == 0 { return 1 }",
      probe: (exp) => assert.equal(exp.k5Epoch(0, ALLOW), DENY),
    },
    {
      name: "admit a negative epoch",
      find: "if epoch < 0 { return -1 }",
      replace: "if epoch < 0 { return 1 }",
      probe: (exp) => assert.equal(exp.k5Epoch(-1, ALLOW), DENY),
    },
    {
      name: "admit a signed or negative UInt64 token",
      find: "if signToken == -1 { return -1 }",
      replace: "if signToken == -1 { return 1 }",
      probe: (exp) => assert.equal(exp.k5U64(0, 0, DENY, 64, ALLOW, ALLOW), DENY),
    },
    {
      name: "drop the hi-half bound on UInt64",
      find: "if hiFits == -1 { return -1 }",
      replace: "if hiFits == -1 { return 1 }",
      probe: (exp) => assert.equal(exp.k5U64(0, 0, ALLOW, 64, DENY, ALLOW), DENY),
    },
    {
      name: "admit an out-of-bounds index",
      find: "if index > limit { return -1 }",
      replace: "if index > limit { return 1 }",
      probe: (exp) => assert.equal(exp.k5Bounds(4, 0, 3, ALLOW), DENY),
    },
    {
      name: "drop the negative-index refusal",
      find: "if index < 0 { return -1 }",
      replace: "if index < 0 { return 1 }",
      probe: (exp) => assert.equal(exp.k5Bounds(-1, 0, 10, ALLOW), DENY),
    },
    {
      name: "admit malformed 110 on ops 0-6",
      find: "if reply == 110 { return -1 }",
      replace: "if reply == 110 { return 1 }",
      probe: (exp) => {
        for (let op = 0; op <= 6; op++) assert.equal(exp.k5Ops(op, 110, ALLOW), DENY);
      },
    },
    {
      name: "admit unlisted 111 on ops 0-6",
      find: "if reply == 111 { return -1 }",
      replace: "if reply == 111 { return 1 }",
      probe: (exp) => {
        for (let op = 0; op <= 6; op++) assert.equal(exp.k5Ops(op, 111, ALLOW), DENY);
      },
    },
    {
      name: "let an unknown op stay Active",
      find: "if op > 6 { return 0 }",
      replace: "if op > 6 { return 1 }",
      probe: (exp) => assert.equal(exp.k5Ops(7, 100, ALLOW), UNKNOWN),
    },
    {
      name: "let a malformed CLI verdict become ALLOW",
      find: "if verdict == 1 { return 1 }\n  return -1",
      replace: "if verdict == 1 { return 1 }\n  return 1",
      probe: (exp) => {
        assert.equal(exp.k5Cli(110, ALLOW), DENY);
        assert.equal(exp.k5Cli(2, ALLOW), DENY);
      },
    },
    {
      name: "treat wire -128 as a verdict",
      find: "if verdict == -128 { return 0 }",
      replace: "if verdict == -128 { return 1 }",
      probe: (exp) => assert.equal(exp.k5Cli(-128, ALLOW), UNKNOWN),
    },
    {
      name: "widen K3 domain bounds so 2 and wire -128 are in domain",
      find: "if v > 1 { return 0 }\n  if v < -1 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < -128 { return 0 }",
      probe: (exp) => {
        assert.equal(exp.k5And(2, ALLOW), UNKNOWN);
        assert.equal(exp.k5And(-128, ALLOW), UNKNOWN);
      },
    },
    {
      name: "widen evidence bounds so 2 counts as fresh evidence",
      find: "if v > 1 { return 0 }\n  if v < 0 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < 0 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { evidenceComplete: 2 }), UNKNOWN),
    },
    {
      name: "replace Kleene AND with OR",
      find: "let joined: Int = k5And(left, right)",
      replace: "let joined: Int = k5Or(left, right)",
      probe: (exp) => assert.equal(callAdmit(exp, { clockV: DENY }), DENY),
    },
    {
      name: "drop the admit clock domain check",
      find: "if k5DomainOk(clockV) != 1 { return 0 }",
      replace: "if clockV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { clockV: 2, boundsV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit epoch domain check",
      find: "if k5DomainOk(epochV) != 1 { return 0 }",
      replace: "if epochV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { epochV: 2, boundsV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit u64 domain check",
      find: "if k5DomainOk(u64V) != 1 { return 0 }",
      replace: "if u64V == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { u64V: 2, boundsV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit bounds domain check",
      find: "if k5DomainOk(boundsV) != 1 { return 0 }",
      replace: "if boundsV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { boundsV: 2, clockV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit cli domain check",
      find: "if k5DomainOk(cliV) != 1 { return 0 }",
      replace: "if cliV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { cliV: -128, clockV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit ops domain check",
      find: "if k5DomainOk(opsV) != 1 { return 0 }",
      replace: "if opsV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { opsV: 2, clockV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit narrow domain check",
      find: "if k5DomainOk(narrowV) != 1 { return 0 }",
      replace: "if narrowV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { narrowV: 2, clockV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit evidence domain check",
      find: "if k5EvidenceOk(evidenceComplete) != 1 { return 0 }",
      replace: "if evidenceComplete == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { evidenceComplete: 2 }), UNKNOWN),
    },
    {
      name: "drop sign -1 with hi >= 0 refusal",
      find: "if hi >= 0 { return -1 }",
      replace: "if hi > 2147483647 { return -1 }",
      probe: (exp) => assert.equal(exp.k5NarrowSigned(0, 1, DENY, ALLOW), DENY),
    },
    {
      name: "drop hi 0 with negative lo refusal",
      find: "if lo < 0 { return -1 }",
      replace: "if lo < -2147483648 { return -1 }",
      probe: (exp) => assert.equal(exp.k5NarrowSigned(0, -1, ALLOW, ALLOW), DENY),
    },
    {
      name: "drop hi -1 with non-negative lo refusal",
      find: "if lo >= 0 { return -1 }",
      replace: "if lo > 2147483647 { return -1 }",
      probe: (exp) => assert.equal(exp.k5NarrowSigned(-1, 0, DENY, ALLOW), DENY),
    },
  ];

  for (const mutant of mutants) {
    it(`catches ${mutant.name}`, async () => {
      assert.equal(FUNGI_SRC.split(mutant.find).length - 1, 1, mutant.name);
      const mutated = mutatedExports(FUNGI_SRC.replace(mutant.find, mutant.replace));
      let caught = false;
      try {
        mutant.probe(mutated);
      } catch {
        caught = true;
      }
      assert.equal(caught, true, `MUTANT ESCAPED: ${mutant.name}`);
    });
  }
});
