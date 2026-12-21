import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WASM_PATH = path.join(ROOT, "wasm", "k3_acl.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(path.join(ROOT, "src", "k3_acl.fungi"), "utf8");

const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;
const CODES = [DENY, UNKNOWN, ALLOW];
const OUT_OF_DOMAIN = [-2, 2, -128, 7, 2147483647, -2147483648];
const GRID = [...CODES, ...OUT_OF_DOMAIN];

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

function domainOk(v) {
  return v === DENY || v === UNKNOWN || v === ALLOW;
}

function refAnd(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  if (a === DENY || b === DENY) return DENY;
  if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
  return ALLOW;
}

function refEvaluate(grant, completeness, currency, authority, applicability, effectAuth) {
  if (!domainOk(grant) || !domainOk(effectAuth)) return UNKNOWN;
  if (!domainOk(completeness) || !domainOk(currency) || !domainOk(authority) || !domainOk(applicability)) {
    return UNKNOWN;
  }
  if (completeness !== ALLOW || currency !== ALLOW || authority !== ALLOW || applicability !== ALLOW) {
    return UNKNOWN;
  }
  const entitlement = grant === DENY ? DENY : grant === ALLOW ? ALLOW : UNKNOWN;
  return refAnd(entitlement, effectAuth);
}

describe("k3_acl.wasm build manifest", () => {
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

describe("Kleene AND inside the ACL module", () => {
  it("locks all 9 pairs and DENY AND UNKNOWN versus UNKNOWN AND UNKNOWN", () => {
    for (const [a, b, expected] of AND_TABLE) {
      assert.equal(ex.k3AclAnd(a, b), expected, `AND ${a}, ${b}`);
    }
    assert.equal(ex.k3AclAnd(DENY, UNKNOWN), DENY);
    assert.equal(ex.k3AclAnd(UNKNOWN, UNKNOWN), UNKNOWN);
  });

  it("rejects out-of-domain operands", () => {
    for (const bad of OUT_OF_DOMAIN) {
      assert.equal(ex.k3AclDomainOk(bad), UNKNOWN, `domain ${bad}`);
      assert.equal(ex.k3AclAnd(bad, ALLOW), UNKNOWN, `AND ${bad}`);
      assert.equal(ex.k3AclAnd(ALLOW, bad), UNKNOWN, `AND right ${bad}`);
    }
  });
});

describe("ACL entitlement distinction", () => {
  it("denies a known absent grant on a complete current authoritative applicable ACL", () => {
    assert.equal(ex.k3AclEvidenceUsable(ALLOW, ALLOW, ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k3AclEvaluate(DENY, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), DENY);
    assert.equal(ex.k3AclEvaluate(DENY, ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), DENY);
    assert.equal(ex.k3AclEvaluate(DENY, ALLOW, ALLOW, ALLOW, ALLOW, DENY), DENY);
    assert.notEqual(ex.k3AclEvaluate(DENY, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN);
  });

  it("returns UNKNOWN for unavailable, incomplete, stale, non-authoritative, or inapplicable evidence", () => {
    assert.equal(ex.k3AclEvaluate(ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, DENY, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, DENY, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, UNKNOWN, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, DENY, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, DENY, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(DENY, UNKNOWN, ALLOW, ALLOW, ALLOW, DENY), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, DENY, ALLOW, ALLOW, ALLOW, DENY), UNKNOWN);
    assert.notEqual(ex.k3AclEvaluate(ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW), DENY);
    assert.notEqual(ex.k3AclEvaluate(ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW), ALLOW);
  });

  it("allows a present grant only when evidence is usable and effect authorization is ALLOW", () => {
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), ALLOW);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, DENY), DENY);
    assert.equal(ex.k3AclEvaluate(UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k3AclEvaluate(UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW, DENY), DENY);
  });

  it("returns UNKNOWN for an out-of-domain token in every position", () => {
    for (const bad of OUT_OF_DOMAIN) {
      assert.equal(ex.k3AclEvaluate(bad, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN, `grant ${bad}`);
      assert.equal(ex.k3AclEvaluate(ALLOW, bad, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN, `completeness ${bad}`);
      assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, bad, ALLOW, ALLOW, ALLOW), UNKNOWN, `currency ${bad}`);
      assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, bad, ALLOW, ALLOW), UNKNOWN, `authority ${bad}`);
      assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, bad, ALLOW), UNKNOWN, `applicability ${bad}`);
      assert.equal(ex.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, bad), UNKNOWN, `effect ${bad}`);
      assert.equal(ex.k3AclEvidenceUsable(bad, ALLOW, ALLOW, ALLOW), UNKNOWN, `usable ${bad}`);
    }
  });
});

describe("adversarial ACL grid", () => {
  it("allows only the decided happy path and matches the reference on every cell", () => {
    assert.equal(GRID.length, 9);
    let cells = 0;
    let allows = 0;
    let badAllows = 0;
    let outside = 0;
    let mismatches = 0;
    let first = "";
    for (const grant of GRID) {
      for (const completeness of GRID) {
        for (const currency of GRID) {
          for (const authority of GRID) {
            for (const applicability of GRID) {
              for (const effectAuth of GRID) {
                const got = ex.k3AclEvaluate(grant, completeness, currency, authority, applicability, effectAuth);
                const want = refEvaluate(grant, completeness, currency, authority, applicability, effectAuth);
                cells += 1;
                if (got !== DENY && got !== UNKNOWN && got !== ALLOW) outside += 1;
                if (got !== want) {
                  mismatches += 1;
                  if (first === "") {
                    first = `${grant},${completeness},${currency},${authority},${applicability},${effectAuth} got ${got} want ${want}`;
                  }
                }
                if (got === ALLOW) {
                  allows += 1;
                  if (grant !== ALLOW || completeness !== ALLOW || currency !== ALLOW || authority !== ALLOW || applicability !== ALLOW || effectAuth !== ALLOW) {
                    badAllows += 1;
                  }
                }
              }
            }
          }
        }
      }
    }
    assert.equal(cells, 531441);
    assert.equal(mismatches, 0, first);
    assert.equal(allows, 1);
    assert.equal(badAllows, 0);
    assert.equal(outside, 0);
  });
});

async function compileModule(src) {
  const parsed = L.parseProgram(src, "k3_acl.fungi", { requireVersionHeader: true });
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
      name: "map a known absent grant in a complete ACL to UNKNOWN",
      find: "if grant == -1 { return k3AclAnd(-1, effectAuth) }",
      replace: "if grant == -1 { return 0 }",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(DENY, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), DENY),
    },
    {
      name: "map an unavailable or incomplete ACL to DENY",
      find: "if k3AclEvidenceUsable(completeness, currency, authorityToken, applicability) != 1 { return 0 }",
      replace: "if k3AclEvidenceUsable(completeness, currency, authorityToken, applicability) != 1 { return -1 }",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN),
    },
    {
      name: "map an unavailable or incomplete ACL to ALLOW",
      find: "if k3AclEvidenceUsable(completeness, currency, authorityToken, applicability) != 1 { return 0 }",
      replace: "if k3AclEvidenceUsable(completeness, currency, authorityToken, applicability) != 1 { return 1 }",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN),
    },
    {
      name: "drop the ACL-completeness check",
      find: "if completeness != 1 { return 0 }\n",
      replace: "",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, UNKNOWN, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN),
    },
    {
      name: "drop the ACL-currency check",
      find: "if currency != 1 { return 0 }\n",
      replace: "",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, ALLOW, DENY, ALLOW, ALLOW, ALLOW), UNKNOWN),
    },
    {
      name: "drop the ACL-applicability check",
      find: "if applicability != 1 { return 0 }\n",
      replace: "",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN, ALLOW), UNKNOWN),
    },
    {
      name: "drop the ACL-authority check",
      find: "if authorityToken != 1 { return 0 }\n",
      replace: "",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, ALLOW, ALLOW, DENY, ALLOW, ALLOW), UNKNOWN),
    },
    {
      name: "drop the separate effect-authorization check",
      find: "if grant == -1 { return k3AclAnd(-1, effectAuth) }\n  if grant == 0 { return k3AclAnd(0, effectAuth) }\n  if grant == 1 { return k3AclAnd(1, effectAuth) }",
      replace: "if grant == -1 { return -1 }\n  if grant == 0 { return 0 }\n  if grant == 1 { return 1 }",
      probe: (exp) => assert.equal(exp.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), UNKNOWN),
    },
    {
      name: "replace Kleene AND with OR",
      find: "if a == -1 { return -1 }\n  if b == -1 { return -1 }\n  if a == 0 { return 0 }\n  if b == 0 { return 0 }\n  return 1",
      replace: "if a == 1 { return 1 }\n  if b == 1 { return 1 }\n  if a == 0 { return 0 }\n  if b == 0 { return 0 }\n  return -1",
      probe: (exp) => {
        assert.equal(exp.k3AclAnd(DENY, UNKNOWN), DENY);
        assert.equal(exp.k3AclEvaluate(DENY, ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), DENY);
        assert.equal(exp.k3AclEvaluate(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), UNKNOWN);
      },
    },
    {
      name: "drop the domain checks on the grant and ACL tokens",
      find: "if v > 1 { return 0 }\n  if v < -1 { return 0 }\n",
      replace: "if v == v { return 1 }\n",
      probe: (exp) => assert.equal(exp.k3AclAnd(2, ALLOW), UNKNOWN),
    },
    {
      name: "widen the domain upper bound from > 1 to > 2",
      find: "if v > 1 { return 0 }",
      replace: "if v > 2 { return 0 }",
      probe: (exp) => assert.equal(exp.k3AclAnd(2, ALLOW), UNKNOWN),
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
