import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WASM_PATH = path.join(ROOT, "wasm", "k3_derived_ops.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(path.join(ROOT, "src", "k3_derived_ops.fungi"), "utf8");

const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;
const CODES = [DENY, UNKNOWN, ALLOW];
const OUT_OF_DOMAIN = [-2, 2, -128, 2147483647, -2147483648];
const EVIDENCE_OUT = [2, -2, -128, 3, -3, 7, 2147483647, -2147483648];
const OPERAND_OUT = [2, -2, -128, 7, 2147483647, -2147483648];

const NOT_TABLE = [
  [DENY, ALLOW],
  [UNKNOWN, UNKNOWN],
  [ALLOW, DENY],
];

const AND_TABLE = [
  [DENY, DENY, DENY],
  [DENY, UNKNOWN, DENY],
  [DENY, ALLOW, DENY],
  [UNKNOWN, DENY, DENY],
  [UNKNOWN, UNKNOWN, UNKNOWN],
  [UNKNOWN, ALLOW, UNKNOWN],
  [ALLOW, DENY, DENY],
  [ALLOW, UNKNOWN, UNKNOWN],
  [ALLOW, ALLOW, ALLOW],
];

const OR_TABLE = [
  [DENY, DENY, DENY],
  [DENY, UNKNOWN, UNKNOWN],
  [DENY, ALLOW, ALLOW],
  [UNKNOWN, DENY, UNKNOWN],
  [UNKNOWN, UNKNOWN, UNKNOWN],
  [UNKNOWN, ALLOW, ALLOW],
  [ALLOW, DENY, ALLOW],
  [ALLOW, UNKNOWN, ALLOW],
  [ALLOW, ALLOW, ALLOW],
];

const IMPLIES_TABLE = [
  [DENY, DENY, ALLOW],
  [DENY, UNKNOWN, ALLOW],
  [DENY, ALLOW, ALLOW],
  [UNKNOWN, DENY, UNKNOWN],
  [UNKNOWN, UNKNOWN, UNKNOWN],
  [UNKNOWN, ALLOW, ALLOW],
  [ALLOW, DENY, DENY],
  [ALLOW, UNKNOWN, UNKNOWN],
  [ALLOW, ALLOW, ALLOW],
];

const IFF_TABLE = [
  [DENY, DENY, ALLOW],
  [DENY, UNKNOWN, UNKNOWN],
  [DENY, ALLOW, DENY],
  [UNKNOWN, DENY, UNKNOWN],
  [UNKNOWN, UNKNOWN, UNKNOWN],
  [UNKNOWN, ALLOW, UNKNOWN],
  [ALLOW, DENY, DENY],
  [ALLOW, UNKNOWN, UNKNOWN],
  [ALLOW, ALLOW, ALLOW],
];

const XOR_TABLE = [
  [DENY, DENY, DENY],
  [DENY, UNKNOWN, UNKNOWN],
  [DENY, ALLOW, ALLOW],
  [UNKNOWN, DENY, UNKNOWN],
  [UNKNOWN, UNKNOWN, UNKNOWN],
  [UNKNOWN, ALLOW, UNKNOWN],
  [ALLOW, DENY, ALLOW],
  [ALLOW, UNKNOWN, UNKNOWN],
  [ALLOW, ALLOW, DENY],
];

function lookup(table, a, b) {
  const row = table.find((entry) => entry[0] === a && entry[1] === b);
  assert.ok(row, `missing table row ${a}, ${b}`);
  return row[2];
}

function foldOr(a, b, c) {
  return lookup(OR_TABLE, lookup(OR_TABLE, a, b), c);
}

function foldAnd(a, b, c) {
  return lookup(AND_TABLE, lookup(AND_TABLE, a, b), c);
}

describe("k3_derived_ops.wasm build manifest", () => {
  it("matches build-manifest.json SHA-256 hashes", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    for (const [rel, meta] of Object.entries(manifest.artifacts)) {
      const buf = fs.readFileSync(path.join(ROOT, rel));
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      assert.equal(buf.length, meta.bytes, `byte length mismatch for ${rel}`);
      assert.equal(hash, meta.sha256, `SHA-256 mismatch for ${rel}`);
    }
  });
});

describe("strong Kleene truth tables", () => {
  it("locks NOT on the three internal codes", () => {
    for (const [v, expected] of NOT_TABLE) {
      assert.equal(ex.k3Not(v), expected, `NOT ${v}`);
    }
  });

  it("locks all 9 AND pairs", () => {
    for (const [a, b, expected] of AND_TABLE) {
      assert.equal(ex.k3And(a, b), expected, `AND ${a}, ${b}`);
    }
  });

  it("locks all 9 OR pairs", () => {
    for (const [a, b, expected] of OR_TABLE) {
      assert.equal(ex.k3Or(a, b), expected, `OR ${a}, ${b}`);
    }
  });

  it("locks all 9 IMPLIES pairs, including both fail-open cells", () => {
    for (const [a, b, expected] of IMPLIES_TABLE) {
      assert.equal(ex.k3Implies(a, b), expected, `IMPLIES ${a}, ${b}`);
    }
    assert.equal(ex.k3Implies(DENY, UNKNOWN), ALLOW);
    assert.equal(ex.k3Implies(UNKNOWN, ALLOW), ALLOW);
  });

  it("locks all 9 IFF pairs", () => {
    for (const [a, b, expected] of IFF_TABLE) {
      assert.equal(ex.k3Iff(a, b), expected, `IFF ${a}, ${b}`);
    }
  });

  it("locks all 9 XOR pairs", () => {
    for (const [a, b, expected] of XOR_TABLE) {
      assert.equal(ex.k3Xor(a, b), expected, `XOR ${a}, ${b}`);
    }
  });
});

describe("n-ary folds", () => {
  it("locks all 27 ANY3 and ALL3 cells from the binary tables", () => {
    for (const a of CODES) {
      for (const b of CODES) {
        for (const c of CODES) {
          assert.equal(ex.k3Any3(a, b, c), foldOr(a, b, c), `ANY ${a},${b},${c}`);
          assert.equal(ex.k3All3(a, b, c), foldAnd(a, b, c), `ALL ${a},${b},${c}`);
        }
      }
    }
  });

  it("refuses a vacuous empty fold and ignores operands past n", () => {
    assert.equal(ex.k3AllCount(0, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AnyCount(0, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AllCount(4, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AnyCount(-1, DENY, DENY, DENY), UNKNOWN);
    assert.equal(ex.k3AllCount(1, DENY, ALLOW, ALLOW), DENY);
    assert.equal(ex.k3AnyCount(1, ALLOW, DENY, DENY), ALLOW);
    assert.equal(ex.k3AllCount(2, ALLOW, DENY, ALLOW), DENY);
    assert.equal(ex.k3AnyCount(2, DENY, UNKNOWN, ALLOW), UNKNOWN);
    assert.equal(ex.k3AllCount(3, DENY, UNKNOWN, ALLOW), DENY);
    assert.equal(ex.k3AllCount(2, ALLOW, ALLOW, 2), ALLOW);
  });
});

describe("out-of-domain inputs fail closed to UNKNOWN", () => {
  it("rejects -2, 2, -128, INT32_MAX, and INT32_MIN", () => {
    for (const bad of OUT_OF_DOMAIN) {
      assert.equal(ex.k3DomainOk(bad), UNKNOWN, `domain ${bad}`);
      assert.equal(ex.k3Not(bad), UNKNOWN, `NOT ${bad}`);
      assert.equal(ex.k3And(bad, ALLOW), UNKNOWN, `AND ${bad}`);
      assert.equal(ex.k3And(ALLOW, bad), UNKNOWN, `AND right ${bad}`);
      assert.equal(ex.k3Or(bad, DENY), UNKNOWN, `OR ${bad}`);
      assert.equal(ex.k3Implies(bad, ALLOW), UNKNOWN, `IMPLIES ${bad}`);
      assert.equal(ex.k3Iff(ALLOW, bad), UNKNOWN, `IFF ${bad}`);
      assert.equal(ex.k3Xor(bad, DENY), UNKNOWN, `XOR ${bad}`);
      assert.equal(ex.k3Any3(bad, ALLOW, DENY), UNKNOWN, `ANY ${bad}`);
      assert.equal(ex.k3All3(ALLOW, bad, ALLOW), UNKNOWN, `ALL ${bad}`);
      assert.equal(ex.k3ImpliesRequiringEvidence(DENY, DENY, bad), UNKNOWN, `evidence ${bad}`);
      assert.equal(ex.k3UnknownImpliesAllowOrDeny(bad), UNKNOWN, `compound ${bad}`);
    }
  });
});

describe("mandatory evidence-completeness gate", () => {
  it("returns ALLOW only for decided implications with evidenceComplete exactly 1", () => {
    assert.equal(ex.k3ImpliesRequiringEvidence(DENY, DENY, 1), ALLOW);
    assert.equal(ex.k3ImpliesRequiringEvidence(DENY, ALLOW, 1), ALLOW);
    assert.equal(ex.k3ImpliesRequiringEvidence(ALLOW, ALLOW, 1), ALLOW);
    assert.equal(ex.k3ImpliesRequiringEvidence(ALLOW, DENY, 1), DENY);
  });

  it("withholds decided ALLOW implications when evidence is missing", () => {
    assert.equal(ex.k3ImpliesRequiringEvidence(DENY, DENY, 0), UNKNOWN);
    assert.equal(ex.k3ImpliesRequiringEvidence(DENY, ALLOW, 0), UNKNOWN);
    assert.equal(ex.k3ImpliesRequiringEvidence(ALLOW, ALLOW, 0), UNKNOWN);
    assert.equal(ex.k3ImpliesRequiringEvidence(ALLOW, DENY, 0), DENY);
  });

  it("does not lift either fail-open Kleene cell when evidence is complete", () => {
    assert.equal(ex.k3ImpliesRequiringEvidence(DENY, UNKNOWN, 1), UNKNOWN);
    assert.equal(ex.k3ImpliesRequiringEvidence(UNKNOWN, ALLOW, 1), UNKNOWN);
    assert.equal(ex.k3ImpliesRequiringEvidence(UNKNOWN, UNKNOWN, 1), UNKNOWN);
    assert.equal(ex.k3ImpliesRequiringEvidence(ALLOW, UNKNOWN, 1), UNKNOWN);
  });

  it("keeps (UNKNOWN => ALLOW) OR DENY off ALLOW for missing, complete, and illegal evidence", () => {
    assert.equal(ex.k3Implies(UNKNOWN, ALLOW), ALLOW);
    assert.equal(ex.k3Or(ALLOW, DENY), ALLOW);
    assert.equal(ex.k3UnknownImpliesAllowOrDeny(0), UNKNOWN);
    assert.equal(ex.k3UnknownImpliesAllowOrDeny(1), UNKNOWN);
    assert.notEqual(ex.k3UnknownImpliesAllowOrDeny(0), ALLOW);
    assert.notEqual(ex.k3UnknownImpliesAllowOrDeny(1), ALLOW);
    for (const bad of OUT_OF_DOMAIN) {
      assert.notEqual(ex.k3UnknownImpliesAllowOrDeny(bad), ALLOW);
    }
  });

  it("returns UNKNOWN for every in-domain pair when evidenceComplete is out of domain", () => {
    let cells = 0;
    let allowDeny = 0;
    for (const a of CODES) {
      for (const b of CODES) {
        for (const e of EVIDENCE_OUT) {
          assert.equal(
            ex.k3ImpliesRequiringEvidence(a, b, e),
            UNKNOWN,
            `evidence ${a},${b},${e}`,
          );
          cells += 1;
          if (a === ALLOW && b === DENY) allowDeny += 1;
        }
      }
    }
    assert.equal(cells, 72);
    assert.equal(allowDeny, EVIDENCE_OUT.length);
  });

  it("returns UNKNOWN when either operand is out of domain", () => {
    let cells = 0;
    for (const a of OPERAND_OUT) {
      for (const b of CODES) {
        for (const e of [UNKNOWN, ALLOW]) {
          assert.equal(
            ex.k3ImpliesRequiringEvidence(a, b, e),
            UNKNOWN,
            `antecedent ${a},${b},${e}`,
          );
          cells += 1;
        }
      }
    }
    for (const a of CODES) {
      for (const b of OPERAND_OUT) {
        for (const e of [UNKNOWN, ALLOW]) {
          assert.equal(
            ex.k3ImpliesRequiringEvidence(a, b, e),
            UNKNOWN,
            `consequent ${a},${b},${e}`,
          );
          cells += 1;
        }
      }
    }
    assert.equal(cells, 72);
    for (const e of EVIDENCE_OUT) {
      assert.equal(ex.k3UnknownImpliesAllowOrDeny(e), UNKNOWN, `compound ${e}`);
    }
  });
});

async function compileModule(src) {
  const parsed = L.parseProgram(src, "k3_derived_ops.fungi", { requireVersionHeader: true });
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
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && (asm.diagnostics ?? []).length === 0, JSON.stringify(asm.diagnostics));
  const mutated = await WebAssembly.instantiate(asm.wasm, {});
  return mutated.instance.exports;
}

describe("anti-vacuity mutants", () => {
  const mutants = [
    {
      name: "drop the evidence-completeness guard",
      find: "if evidenceComplete != 1 { return k3And(0, lattice) }",
      replace: "// MUTANT: evidence-completeness guard dropped",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(DENY, DENY, 0), UNKNOWN),
    },
    {
      name: "widen IMPLIES so UNKNOWN-free ALLOW admits without complete evidence",
      find: "if evidenceComplete != 1 { return k3And(0, lattice) }",
      replace: "if evidenceComplete < 0 { return k3And(0, lattice) }",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(DENY, DENY, 0), UNKNOWN),
    },
    {
      name: "drop domain bounds checks",
      find: "if v > 1 { return 0 }\n  if v < -1 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < -2 { return 0 }",
      probe: (exp) => assert.equal(exp.k3And(2, ALLOW), UNKNOWN),
    },
    {
      name: "swap AND for OR in the evidence gate",
      find: "return k3And(0, lattice)",
      replace: "return k3Or(0, lattice)",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(DENY, DENY, 0), UNKNOWN),
    },
    {
      name: "widen evidence bounds from > 1 / < 0 to > 2 / < -2",
      find: "if evidenceComplete > 1 { return 0 }\n  if evidenceComplete < 0 { return 0 }",
      replace: "if evidenceComplete > 2 { return 0 }\n  if evidenceComplete < -2 { return 0 }",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(ALLOW, DENY, 2), UNKNOWN),
    },
    {
      name: "drop the evidence upper bound",
      find: "if evidenceComplete > 1 { return 0 }\n",
      replace: "",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(ALLOW, DENY, 2), UNKNOWN),
    },
    {
      name: "drop the evidence lower bound",
      find: "if evidenceComplete < 0 { return 0 }\n",
      replace: "",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(ALLOW, DENY, -2), UNKNOWN),
    },
    {
      name: "drop the gate operand domain checks together with the k3Implies domain checks",
      edits: [
        {
          find: "if k3DomainOk(antecedent) != 1 { return 0 }\n  if k3DomainOk(consequent) != 1 { return 0 }\n",
          replace: "",
        },
        {
          find: "if k3DomainOk(a) != 1 { return 0 }\n  if k3DomainOk(b) != 1 { return 0 }\n  return k3Or(k3Not(a), b)",
          replace: "return k3Or(k3Not(a), b)",
        },
      ],
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(2, ALLOW, 1), UNKNOWN),
    },
    {
      name: "re-admit UNKNOWN by dropping both decided-operand checks",
      find: "if antecedent == 0 { return 0 }\n  if consequent == 0 { return 0 }\n",
      replace: "",
      probe: (exp) => {
        assert.equal(exp.k3ImpliesRequiringEvidence(UNKNOWN, ALLOW, 1), UNKNOWN);
        assert.equal(exp.k3ImpliesRequiringEvidence(DENY, UNKNOWN, 1), UNKNOWN);
      },
    },
    {
      name: "change evidenceComplete != 1 to < 1 and drop the upper bound",
      find: "if evidenceComplete > 1 { return 0 }\n  if evidenceComplete < 0 { return 0 }\n  let lattice: Int = k3Implies(antecedent, consequent)\n  if evidenceComplete != 1 { return k3And(0, lattice) }",
      replace: "if evidenceComplete < 0 { return 0 }\n  let lattice: Int = k3Implies(antecedent, consequent)\n  if evidenceComplete < 1 { return k3And(0, lattice) }",
      probe: (exp) => assert.equal(exp.k3ImpliesRequiringEvidence(DENY, DENY, 2), UNKNOWN),
    },
  ];

  for (const mutant of mutants) {
    it(`catches ${mutant.name}`, async () => {
      const edits = mutant.edits ?? [{ find: mutant.find, replace: mutant.replace }];
      let mutatedSrc = FUNGI_SRC;
      for (const edit of edits) {
        assert.equal(mutatedSrc.split(edit.find).length - 1, 1, `anchor count for ${mutant.name}`);
        const replaced = mutatedSrc.replace(edit.find, edit.replace);
        assert.notEqual(replaced, mutatedSrc, `edit missed for ${mutant.name}`);
        mutatedSrc = replaced;
      }
      assert.notEqual(mutatedSrc, FUNGI_SRC);
      const mutated = await compileModule(mutatedSrc);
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
