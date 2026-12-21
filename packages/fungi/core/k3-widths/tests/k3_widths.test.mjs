import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC_PATH = path.join(ROOT, "src", "k3_widths.fungi");
const WASM_PATH = path.join(ROOT, "wasm", "k3_widths.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(SRC_PATH, "utf8");
const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;
const CODES = [ALLOW, UNKNOWN, DENY];
const BOUNDARY = [0, 1, -1, 2, -2, 127, 128, -128, -129, 32767, 32768, -32768, -32769, 2147483647, -2147483648];
const HAPPY = {
  operatorV: ALLOW,
  negV: ALLOW,
  storeV: ALLOW,
  widthV: ALLOW,
  narrowV: ALLOW,
  numberV: ALLOW,
  evidenceComplete: ALLOW,
};

function domainOk(v) {
  return v === ALLOW || v === UNKNOWN || v === DENY;
}

function evidenceOk(v) {
  return v === 0 || v === 1;
}

function refNot(v) {
  if (!domainOk(v)) return UNKNOWN;
  if (v === ALLOW) return DENY;
  if (v === DENY) return ALLOW;
  return UNKNOWN;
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

function refImplies(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  return refOr(refNot(a), b);
}

function refXnor(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  return refAnd(refImplies(a, b), refImplies(b, a));
}

function refXor(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  return refAnd(refOr(a, b), refNot(refAnd(a, b)));
}

function refExactly3(a, b, c) {
  if (!domainOk(a) || !domainOk(b) || !domainOk(c)) return UNKNOWN;
  const allows = [a, b, c].filter((v) => v === ALLOW).length;
  const unknowns = [a, b, c].filter((v) => v === UNKNOWN).length;
  if (allows > 1) return DENY;
  if (allows === 1 && unknowns === 0) return ALLOW;
  if (allows === 0 && unknowns === 0) return DENY;
  return UNKNOWN;
}

function refGated(a, b, evidence) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  if (evidence > 1 || evidence < 0) return UNKNOWN;
  const lattice = refImplies(a, b);
  if (evidence !== 1) return refAnd(UNKNOWN, lattice);
  if (lattice === DENY) return DENY;
  if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
  return lattice;
}

function refStore(width, value, evidence) {
  if (!evidenceOk(evidence) || evidence === 0) return UNKNOWN;
  if (width === 8) {
    if (value > 127 || value < -128) return DENY;
    return ALLOW;
  }
  if (width === 16) {
    if (value > 32767 || value < -32768) return DENY;
    return ALLOW;
  }
  if (width === 32) return ALLOW;
  return UNKNOWN;
}

function refNeg(width, value) {
  if (width === 8) {
    if (value > 127 || value < -128) return UNKNOWN;
    if (value === -128) return DENY;
    return ALLOW;
  }
  if (width === 16) {
    if (value > 32767 || value < -32768) return UNKNOWN;
    if (value === -32768) return DENY;
    return ALLOW;
  }
  if (width === 32) {
    if (value === -2147483648) return DENY;
    return ALLOW;
  }
  return UNKNOWN;
}

function refNarrow(hi, lo, dst, sign, evidence) {
  if (!evidenceOk(evidence) || evidence === 0) return UNKNOWN;
  if (sign === 0 || sign > 1 || sign < -1) return UNKNOWN;
  if (sign === 1 && hi < 0) return DENY;
  if (sign === -1 && hi >= 0) return DENY;
  if (hi === 0) {
    if (lo < 0) return DENY;
    return refStore(dst, lo, 1);
  }
  if (hi === -1) {
    if (lo >= 0) return DENY;
    return refStore(dst, lo, 1);
  }
  return DENY;
}

function callAdmit(exp, over) {
  const a = { ...HAPPY, ...over };
  return exp.k3wAdmit(a.operatorV, a.negV, a.storeV, a.widthV, a.narrowV, a.numberV, a.evidenceComplete);
}

function refAdmit(over) {
  const a = { ...HAPPY, ...over };
  const verdicts = [a.operatorV, a.negV, a.storeV, a.widthV, a.narrowV, a.numberV];
  if (verdicts.some((v) => !domainOk(v))) return UNKNOWN;
  if (!evidenceOk(a.evidenceComplete)) return UNKNOWN;
  let joined = ALLOW;
  for (const v of verdicts) joined = refAnd(joined, v);
  if (a.evidenceComplete === 0) return refAnd(UNKNOWN, joined);
  return joined;
}

function compileModule(src) {
  const parsed = L.parseProgram(src, "k3_widths.fungi", { requireVersionHeader: true });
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

describe("k3_widths.wasm manifest and rebuild", () => {
  it("matches build-manifest.json SHA-256 hashes", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    for (const [rel, meta] of Object.entries(manifest.artifacts)) {
      const buf = fs.readFileSync(path.join(ROOT, rel));
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      assert.equal(buf.length, meta.bytes, rel);
      assert.equal(hash, meta.sha256, rel);
    }
  });

  it("rebuilds byte-identical wasm", async () => {
    const asm = await compileModule(FUNGI_SRC);
    assert.equal(asm.valid, true);
    assert.equal(Buffer.from(asm.wasm).equals(wasmBytes), true);
  });
});

describe("approved operators", () => {
  it("locks the 9-pair tables and the 27-triple exactly-one table", () => {
    for (const a of CODES) {
      for (const b of CODES) {
        assert.equal(ex.k3wNot(a), refNot(a));
        assert.equal(ex.k3wAnd(a, b), refAnd(a, b));
        assert.equal(ex.k3wOr(a, b), refOr(a, b));
        assert.equal(ex.k3wImplies(a, b), refImplies(a, b));
        assert.equal(ex.k3wXnor(a, b), refXnor(a, b));
        assert.equal(ex.k3wXor(a, b), refXor(a, b));
        assert.equal(ex.k3wExactlyOne2(a, b), refXor(a, b));
        for (const evidence of [0, 1, 2, -128]) {
          assert.equal(ex.k3wImpliesGated(a, b, evidence), refGated(a, b, evidence));
        }
        for (const c of CODES) {
          const got = ex.k3wExactlyOne3(a, b, c);
          assert.equal(got, refExactly3(a, b, c));
          assert.ok(got === ALLOW || got === UNKNOWN || got === DENY);
        }
      }
    }
    assert.equal(ex.k3wXnor(ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k3wXnor(DENY, DENY), ALLOW);
    assert.equal(ex.k3wXnor(ALLOW, DENY), DENY);
    assert.equal(ex.k3wXnor(ALLOW, UNKNOWN), UNKNOWN);
    assert.equal(ex.k3wExactlyOne2(ALLOW, DENY), ALLOW);
    assert.equal(ex.k3wExactlyOne2(ALLOW, ALLOW), DENY);
    assert.equal(ex.k3wExactlyOne2(ALLOW, UNKNOWN), UNKNOWN);
    assert.equal(ex.k3wExactlyOne3(ALLOW, DENY, DENY), ALLOW);
    assert.equal(ex.k3wExactlyOne3(ALLOW, ALLOW, DENY), DENY);
    assert.equal(ex.k3wExactlyOne3(ALLOW, DENY, UNKNOWN), UNKNOWN);
    assert.equal(ex.k3wExactlyOne3(DENY, DENY, UNKNOWN), UNKNOWN);
    assert.equal(ex.k3wImplies(DENY, UNKNOWN), ALLOW);
    assert.equal(ex.k3wImplies(UNKNOWN, ALLOW), ALLOW);
    assert.equal(ex.k3wImpliesGated(DENY, UNKNOWN, ALLOW), UNKNOWN);
    assert.equal(ex.k3wImpliesGated(UNKNOWN, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3wImpliesGated(DENY, DENY, 0), UNKNOWN);
    assert.equal(ex.k3wImpliesGated(ALLOW, ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k3wAnd(-128, ALLOW), UNKNOWN);
    assert.equal(ex.k3wXnor(2, ALLOW), UNKNOWN);
  });
});

describe("widths and guards", () => {
  it("refuses width minima without computing a negation", () => {
    assert.equal(ex.k3wNegMin(8, -128), DENY);
    assert.equal(ex.k3wNegMin(8, -127), ALLOW);
    assert.equal(ex.k3wNegMin(8, 128), UNKNOWN);
    assert.equal(ex.k3wNegMin(16, -32768), DENY);
    assert.equal(ex.k3wNegMin(16, -32767), ALLOW);
    assert.equal(ex.k3wNegMin(32, -2147483648), DENY);
    assert.equal(ex.k3wNegMin(32, 1), ALLOW);
    assert.equal(ex.k3wNegMin(7, 1), UNKNOWN);
    assert.equal(ex.k3wNegMin64(-2147483648, 0, 1), DENY);
    assert.equal(ex.k3wNegMin64(-2147483648, 1, 1), ALLOW);
    assert.equal(ex.k3wNegMin64(-2147483648, 0, 0), UNKNOWN);
  });

  it("checks the range before store and rejects an unknown width", () => {
    assert.equal(ex.k3wStore(8, 127, 1), ALLOW);
    assert.equal(ex.k3wStore(8, -128, 1), ALLOW);
    assert.equal(ex.k3wStore(8, 128, 1), DENY);
    assert.equal(ex.k3wStore(8, -129, 1), DENY);
    assert.equal(ex.k3wStore(8, 1, 0), UNKNOWN);
    assert.equal(ex.k3wStore(16, 32767, 1), ALLOW);
    assert.equal(ex.k3wStore(16, 32768, 1), DENY);
    assert.equal(ex.k3wStore(16, -32769, 1), DENY);
    assert.equal(ex.k3wStore(32, -2147483648, 1), ALLOW);
    assert.equal(ex.k3wStore(64, 1, 1), UNKNOWN);
    assert.equal(ex.k3wStore(7, 1, 1), UNKNOWN);
    assert.equal(ex.k3wStore(0, 1, 1), UNKNOWN);
  });

  it("keeps verdicts and integers disjoint, including wire -128", () => {
    assert.equal(ex.k3wReadVerdict(ALLOW), ALLOW);
    assert.equal(ex.k3wReadVerdict(UNKNOWN), UNKNOWN);
    assert.equal(ex.k3wReadVerdict(DENY), DENY);
    assert.equal(ex.k3wReadVerdict(-128), UNKNOWN);
    assert.equal(ex.k3wReadVerdict(2), UNKNOWN);
    assert.equal(ex.k3wReadVerdict(127), UNKNOWN);
    assert.equal(ex.k3wReadInt(-1), UNKNOWN);
    assert.equal(ex.k3wReadInt(0), UNKNOWN);
    assert.equal(ex.k3wReadInt(1), UNKNOWN);
    assert.equal(ex.k3wReadInt(-128), ALLOW);
    assert.equal(ex.k3wReadInt(127), ALLOW);
  });

  it("narrows only after the sign is decided and denies NaN", () => {
    assert.equal(ex.k3wNarrow(0, 5, 8, 1, 1), ALLOW);
    assert.equal(ex.k3wNarrow(0, 5, 32, 0, 1), UNKNOWN);
    assert.equal(ex.k3wNarrow(1, 0, 32, 1, 1), DENY);
    assert.equal(ex.k3wNarrow(-1, -1, 32, 1, 1), DENY);
    assert.equal(ex.k3wNarrow(0, 200, 8, 1, 1), DENY);
    assert.equal(ex.k3wNarrow(0, 5, 8, 1, 0), UNKNOWN);
    assert.equal(ex.k3wNarrow(-2147483648, 0, 32, -1, 1), DENY);
    assert.equal(ex.k3wNumber(0, 5, 8, 1), ALLOW);
    assert.equal(ex.k3wNumber(2, 5, 8, 1), DENY);
    assert.equal(ex.k3wNumber(2, 5, 8, 0), UNKNOWN);
    assert.equal(ex.k3wNumber(1, 5, 8, 1), UNKNOWN);
  });
});

describe("composed admission", () => {
  it("allows only the decided happy path and keeps out-of-domain input unknown beside DENY", () => {
    assert.equal(callAdmit(ex, {}), ALLOW);
    assert.equal(callAdmit(ex, { operatorV: DENY, negV: UNKNOWN }), DENY);
    assert.equal(callAdmit(ex, { evidenceComplete: 0 }), UNKNOWN);
    assert.equal(callAdmit(ex, { operatorV: DENY, evidenceComplete: 0 }), DENY);
    const probes = [
      { operatorV: 2, widthV: DENY },
      { negV: 2, widthV: DENY },
      { storeV: -128, widthV: DENY },
      { widthV: 2, operatorV: DENY },
      { narrowV: -128, operatorV: DENY },
      { numberV: 2, operatorV: DENY },
      { evidenceComplete: 2 },
      { evidenceComplete: -128, operatorV: DENY },
    ];
    for (const over of probes) {
      const got = callAdmit(ex, over);
      assert.equal(got, UNKNOWN, JSON.stringify(over));
      assert.equal(got, refAdmit(over));
    }
  });

  it("locks the admission sample", () => {
    const quad = [DENY, UNKNOWN, ALLOW, 2];
    let allows = 0;
    let checked = 0;
    for (const operatorV of quad) {
      for (const negV of quad) {
        for (const storeV of quad) {
          for (const widthV of quad) {
            for (const narrowV of quad) {
              for (const numberV of quad) {
                for (const evidenceComplete of [0, 1, 2, -128]) {
                  const over = { operatorV, negV, storeV, widthV, narrowV, numberV, evidenceComplete };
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
    assert.equal(checked, 16384);
    assert.equal(allows, 1);
  });
});

describe("boundary grid", () => {
  it("locks store and negation over the boundary set", () => {
    const widths = [8, 16, 32, 64, 0, 7, -128];
    let store8 = 0;
    let store16 = 0;
    let store32 = 0;
    let neg8 = 0;
    for (const width of widths) {
      for (const value of BOUNDARY) {
        for (const evidence of [0, 1, 2, -128]) {
          const stored = ex.k3wStore(width, value, evidence);
          assert.equal(stored, refStore(width, value, evidence));
          assert.ok(stored === ALLOW || stored === UNKNOWN || stored === DENY);
          if (stored === ALLOW && width === 8) store8 += 1;
          if (stored === ALLOW && width === 16) store16 += 1;
          if (stored === ALLOW && width === 32) store32 += 1;
        }
        const neg = ex.k3wNegMin(width, value);
        assert.equal(neg, refNeg(width, value));
        if (neg === ALLOW && width === 8) neg8 += 1;
      }
    }
    assert.equal(store8, 7);
    assert.equal(store16, 11);
    assert.equal(store32, 15);
    assert.equal(neg8, 6);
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
      name: "drop Int8 minimum negation refusal",
      find: "if value == -128 { return -1 }",
      replace: "if value == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3wNegMin(8, -128), DENY),
    },
    {
      name: "drop Int16 minimum negation refusal",
      find: "if value == -32768 { return -1 }",
      replace: "if value == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3wNegMin(16, -32768), DENY),
    },
    {
      name: "drop Int32 minimum negation refusal",
      find: "if value == -2147483648 { return -1 }",
      replace: "if value == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3wNegMin(32, -2147483648), DENY),
    },
    {
      name: "drop Int64 minimum negation refusal",
      find: "if hi == -2147483648 {\n    if lo == 0 { return -1 }\n  }",
      replace: "if hi == -2147483648 {\n    if lo == 0 { return 1 }\n  }",
      probe: (exp) => assert.equal(exp.k3wNegMin64(-2147483648, 0, 1), DENY),
    },
    {
      name: "drop the Int8 range check before store",
      find: "if value > 127 { return -1 }\n    if value < -128 { return -1 }",
      replace: "if value == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3wStore(8, 128, 1), DENY),
    },
    {
      name: "drop the Int16 range check before store",
      find: "if value > 32767 { return -1 }\n    if value < -32768 { return -1 }",
      replace: "if value == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3wStore(16, 32768, 1), DENY),
    },
    {
      name: "admit an unknown width",
      find: "if width == 64 { return 0 }\n  return 0",
      replace: "if width == 64 { return 0 }\n  return 1",
      probe: (exp) => assert.equal(exp.k3wStore(7, 1, 1), UNKNOWN),
    },
    {
      name: "treat wire -128 as a verdict",
      find: "if v < -1 { return 0 }\n  return v",
      replace: "if v < -128 { return 0 }\n  return v",
      probe: (exp) => assert.equal(exp.k3wReadVerdict(-128), UNKNOWN),
    },
    {
      name: "treat a verdict token as an integer",
      find: "if v == -1 { return 0 }\n  if v == 0 { return 0 }\n  if v == 1 { return 0 }\n  return 1",
      replace: "if v == 3 { return 0 }\n  if v == 0 { return 0 }\n  if v == 1 { return 0 }\n  return 1",
      probe: (exp) => assert.equal(exp.k3wReadInt(-1), UNKNOWN),
    },
    {
      name: "drop the checked-narrowing refusal",
      find: "return k3wStore(dstWidth, lo, 1)\n  }\n  return -1",
      replace: "return k3wStore(dstWidth, lo, 1)\n  }\n  return 1",
      probe: (exp) => assert.equal(exp.k3wNarrow(1, 0, 32, 1, 1), DENY),
    },
    {
      name: "narrow before deciding the sign",
      find: "if signDecided == 0 { return 0 }",
      replace: "if signDecided == 3 { return 0 }",
      probe: (exp) => assert.equal(exp.k3wNarrow(0, 5, 32, 0, 1), UNKNOWN),
    },
    {
      name: "map NaN to UNKNOWN",
      find: "if classToken == 2 { return -1 }",
      replace: "if classToken == 2 { return 0 }",
      probe: (exp) => assert.equal(exp.k3wNumber(2, 5, 8, 1), DENY),
    },
    {
      name: "drop exactly-one-of-3 duplicate detection",
      find: "if a == 1 {\n    if b == 1 { return -1 }",
      replace: "if a == 1 {\n    if b == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3wExactlyOne3(ALLOW, ALLOW, DENY), DENY),
    },
    {
      name: "drop exactly-one-of-2 duplicate detection",
      find: "let both: Int = k3wAnd(a, b)\n  return k3wAnd(either, k3wNot(both))\n}\n\npure flow k3wExactlyOne3",
      replace: "let both: Int = k3wAnd(a, b)\n  return either\n}\n\npure flow k3wExactlyOne3",
      probe: (exp) => assert.equal(exp.k3wExactlyOne2(ALLOW, ALLOW), DENY),
    },
    {
      name: "let gated IMPLIES admit without complete evidence",
      find: "if evidenceComplete != 1 { return k3wAnd(0, lattice) }",
      replace: "if evidenceComplete == 3 { return k3wAnd(0, lattice) }",
      probe: (exp) => assert.equal(exp.k3wImpliesGated(DENY, DENY, 0), UNKNOWN),
    },
    {
      name: "replace Kleene AND with OR",
      find: "let joined: Int = k3wAnd(left, right)",
      replace: "let joined: Int = k3wOr(left, right)",
      probe: (exp) => assert.equal(callAdmit(exp, { operatorV: DENY, negV: UNKNOWN }), DENY),
    },
    {
      name: "widen K3 domain bounds so 2 and wire -128 are in domain",
      find: "if v > 1 { return 0 }\n  if v < -1 { return 0 }\n  return 1",
      replace: "if v > 2 { return 0 }\n  if v < -128 { return 0 }\n  return 1",
      probe: (exp) => assert.equal(exp.k3wAnd(-128, ALLOW), UNKNOWN),
    },
    {
      name: "widen evidence bounds so 2 counts as fresh evidence",
      find: "if v > 1 { return 0 }\n  if v < 0 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < 0 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { evidenceComplete: 2 }), UNKNOWN),
    },
    {
      name: "drop the admit operator domain check",
      find: "if k3wDomainOk(operatorV) != 1 { return 0 }",
      replace: "if operatorV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { operatorV: 2, widthV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit negation domain check",
      find: "if k3wDomainOk(negV) != 1 { return 0 }",
      replace: "if negV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { negV: 2, widthV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit store domain check",
      find: "if k3wDomainOk(storeV) != 1 { return 0 }",
      replace: "if storeV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { storeV: -128, widthV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit width domain check",
      find: "if k3wDomainOk(widthV) != 1 { return 0 }",
      replace: "if widthV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { widthV: 2, operatorV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit narrow domain check",
      find: "if k3wDomainOk(narrowV) != 1 { return 0 }",
      replace: "if narrowV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { narrowV: -128, operatorV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit number domain check",
      find: "if k3wDomainOk(numberV) != 1 { return 0 }",
      replace: "if numberV == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { numberV: 2, operatorV: DENY }), UNKNOWN),
    },
    {
      name: "drop the admit evidence domain check",
      find: "if k3wEvidenceOk(evidenceComplete) != 1 { return 0 }",
      replace: "if evidenceComplete == 3 { return 0 }",
      probe: (exp) => assert.equal(callAdmit(exp, { evidenceComplete: 2 }), UNKNOWN),
    },
  ];

  for (const mutant of mutants) {
    it(`catches ${mutant.name}`, async () => {
      assert.equal(FUNGI_SRC.split(mutant.find).length - 1, 1, mutant.name);
      const mutated = await mutatedExports(FUNGI_SRC.replace(mutant.find, mutant.replace));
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
