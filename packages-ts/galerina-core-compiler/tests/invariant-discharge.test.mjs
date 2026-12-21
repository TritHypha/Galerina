// invariant-discharge.test.mjs — pins the ONE shared static-discharge oracle (S2 fuller-A, RD-0456).
// The whole point of this module is that the governance-verifier and the WAT emitter fold governance
// operands through the SAME function, so they cannot drift. These tests pin the fold's trit for every
// case it proves (and the fail-closed 0 for everything else), plus the conjunction decomposition and the
// structured per-operand discharge.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  foldStaticVerdict,
  flattenGovernanceConjunction,
  dischargeEnsureOperands,
  INTERVAL_CERTIFICATE_SCHEMA,
  canonicalInteger,
  intervalVerdict,
  intervalCertificateDigest,
  certificateBinding,
  dischargeElision,
  dischargeCertifiedInterval,
  elisionFromSolverClaim,
  mayElideRuntimeTrap,
  runtimeTrapDisposition,
} from "../dist/invariant-discharge.js";

const bool = (v) => ({ kind: "boolLiteral", value: v });
const num = (v) => ({ kind: "numberLiteral", value: String(v) });
const bin = (op, l, r) => ({ kind: "binaryExpr", value: op, children: [l, r] });
const not = (x) => ({ kind: "unaryExpr", value: "!", children: [x] });
const id = (v) => ({ kind: "identifier", value: v }); // a runtime operand (never a constant)

test("foldStaticVerdict: boolean literals → ±1", () => {
  assert.equal(foldStaticVerdict(bool("true")), 1);
  assert.equal(foldStaticVerdict(bool("false")), -1);
});

test("foldStaticVerdict: numeric-literal comparisons fold to the right trit", () => {
  assert.equal(foldStaticVerdict(bin(">", num(5), num(0))), 1);
  assert.equal(foldStaticVerdict(bin(">", num(0), num(5))), -1);
  assert.equal(foldStaticVerdict(bin("==", num(3), num(3))), 1);
  assert.equal(foldStaticVerdict(bin("!=", num(3), num(3))), -1);
  assert.equal(foldStaticVerdict(bin("<=", num(2), num(2))), 1);
  assert.equal(foldStaticVerdict(bin(">=", num(1), num(2))), -1);
});

test("foldStaticVerdict: negation of a bool literal (the case the emitter historically missed)", () => {
  // This is the single-witness win: the verifier always proved `!false`/`!true`; now the emitter agrees.
  assert.equal(foldStaticVerdict(not(bool("false"))), 1);  // !false = true
  assert.equal(foldStaticVerdict(not(bool("true"))), -1);  // !true = false
});

test("foldStaticVerdict: anything runtime-dependent is 0 (unknown → keep the gate, fail-closed)", () => {
  assert.equal(foldStaticVerdict(id("x")), 0);
  assert.equal(foldStaticVerdict(bin(">", id("x"), num(0))), 0); // a real param compare — never elided
  assert.equal(foldStaticVerdict(not(id("flag"))), 0);          // negation of a non-constant
  assert.equal(foldStaticVerdict(bin("&&", bool("true"), id("x"))), 0); // a conjunction is not itself a constant
});

test("foldStaticVerdict: conjunction false is decisive despite an unknown operand", () => {
  const values = [
    [bool("false"), -1],
    [bool("true"), 1],
    [id("x"), 0],
  ];
  for (const [left, leftVerdict] of values) {
    for (const [right, rightVerdict] of values) {
      const expected = leftVerdict === -1 || rightVerdict === -1
        ? -1
        : leftVerdict === 1 && rightVerdict === 1 ? 1 : 0;
      assert.equal(foldStaticVerdict(bin("&&", left, right)), expected);
      assert.equal(foldStaticVerdict(bin("and", left, right)), expected);
    }
  }
});

test("flattenGovernanceConjunction: left-assoc && chain → ordered operands; non-conjunction → singleton", () => {
  const chain = bin("&&", bin("&&", bool("true"), id("x")), bin(">", id("y"), num(0)));
  const ops = flattenGovernanceConjunction(chain);
  assert.equal(ops.length, 3);
  assert.equal(ops[0].value, "true");
  assert.equal(ops[1].value, "x");
  assert.equal(ops[2].value, ">");
  // `and` keyword flattens the same as `&&`
  assert.equal(flattenGovernanceConjunction(bin("and", bool("true"), id("z"))).length, 2);
  // a bare comparison is one operand
  assert.equal(flattenGovernanceConjunction(bin(">", id("x"), num(0))).length, 1);
});

test("dischargeEnsureOperands: structured per-operand trit, order-stable", () => {
  // `true && x && (5 > 0)` → [ALLOW(elide), UNKNOWN(keep), ALLOW(elide)]
  const chain = bin("&&", bin("&&", bool("true"), id("x")), bin(">", num(5), num(0)));
  const d = dischargeEnsureOperands(chain);
  assert.deepEqual(d, [
    { operandIdx: 0, staticVerdict: 1 },
    { operandIdx: 1, staticVerdict: 0 },
    { operandIdx: 2, staticVerdict: 1 },
  ]);
  // a statically-DENY operand surfaces as -1 (the emitter collapses the whole min-chain → FUNGI-INV-001)
  const withDeny = bin("&&", id("x"), bool("false"));
  assert.deepEqual(dischargeEnsureOperands(withDeny), [
    { operandIdx: 0, staticVerdict: 0 },
    { operandIdx: 1, staticVerdict: -1 },
  ]);
});

function cert(obligation, lo, hi, bound, claimed, digest) {
  return {
    schema: INTERVAL_CERTIFICATE_SCHEMA,
    obligation,
    lo,
    hi,
    bound,
    claimed,
    digest: digest ?? intervalCertificateDigest(obligation, lo, hi, bound, claimed),
  };
}

test("intervalVerdict: proved, refused, overlapping, and inverted intervals", () => {
  assert.equal(intervalVerdict("lt", 0n, 4n, 5n), 1);
  assert.equal(intervalVerdict("lt", 5n, 9n, 5n), -1);
  assert.equal(intervalVerdict("lt", 3n, 7n, 5n), 0);
  assert.equal(intervalVerdict("le", 0n, 5n, 5n), 1);
  assert.equal(intervalVerdict("le", 6n, 8n, 5n), -1);
  assert.equal(intervalVerdict("gt", 6n, 9n, 5n), 1);
  assert.equal(intervalVerdict("gt", 0n, 5n, 5n), -1);
  assert.equal(intervalVerdict("ge", 5n, 9n, 5n), 1);
  assert.equal(intervalVerdict("ge", 0n, 4n, 5n), -1);
  assert.equal(intervalVerdict("lt", 5n, 4n, 0n), 0);
  assert.equal(intervalVerdict("eq", 0n, 1n, 2n), 0);
});

test("canonicalInteger rejects non-canonical text and keeps integers above 2^53", () => {
  assert.equal(canonicalInteger("0"), 0n);
  assert.equal(canonicalInteger("-12"), -12n);
  assert.equal(canonicalInteger("01"), null);
  assert.equal(canonicalInteger("+1"), null);
  assert.equal(canonicalInteger("-0"), null);
  assert.equal(canonicalInteger("1.5"), null);
  assert.equal(canonicalInteger(""), null);
  const lo = "9007199254740992";
  const bound = "9007199254740993";
  assert.equal(intervalVerdict("lt", BigInt(lo), BigInt(lo), BigInt(bound)), 1);
  const nLo = Number(lo);
  const nBound = Number(bound);
  const numberTrit = nLo < nBound ? 1 : nLo >= nBound ? -1 : 0;
  assert.equal(numberTrit, -1);
  assert.equal(dischargeCertifiedInterval(cert("lt", lo, lo, bound, 1), 1, -1), 1);
});

test("certificateBinding accepts one exact proof and refuses forged or hostile certificates", () => {
  const proof = cert("lt", "0", "4", "5", 1);
  assert.deepEqual(certificateBinding(proof), { certBound: 1, trusted: 1, claim: 1 });
  const forged = cert("lt", "0", "4", "5", 1, proof.digest.slice(0, -1) + (proof.digest.endsWith("0") ? "1" : "0"));
  assert.deepEqual(certificateBinding(forged), { certBound: 0, trusted: 1, claim: 1 });
  assert.equal(certificateBinding(cert("lt", "01", "4", "5", 1)).certBound, 0);
  assert.equal(certificateBinding(cert("lt", "5", "4", "0", 1)).certBound, 0);
  assert.equal(certificateBinding(cert("lt", "5", "9", "5", 1)).trusted, -1);
  assert.equal(certificateBinding(null).certBound, 0);
  assert.equal(certificateBinding([]).certBound, 0);
  const extra = cert("lt", "0", "4", "5", 1);
  extra.note = "no";
  assert.equal(certificateBinding(extra).certBound, 0);
  const getter = cert("lt", "0", "4", "5", 1);
  Object.defineProperty(getter, "claimed", { get() { return 1; }, enumerable: true });
  assert.deepEqual(certificateBinding(getter), { certBound: 0, trusted: 0, claim: 0 });
  const wrongClaim = cert("lt", "0", "4", "5", 2);
  assert.equal(certificateBinding(wrongClaim).certBound, 0);
});

test("dischargeCertifiedInterval elides only a rechecked proof and keeps every unproved obligation", () => {
  const proof = cert("lt", "0", "4", "5", 1);
  assert.equal(dischargeCertifiedInterval(proof, 1, -1), 1);
  assert.equal(dischargeCertifiedInterval(proof, 0, -1), 0);
  assert.equal(dischargeCertifiedInterval(proof, 1, 1), 0);
  assert.equal(dischargeCertifiedInterval(proof, 1, 0), 0);
  const overlap = cert("lt", "3", "7", "5", 1);
  assert.equal(dischargeCertifiedInterval(overlap, 1, -1), 0);
  const deny = cert("lt", "5", "9", "5", 1);
  assert.equal(certificateBinding(deny).certBound, 1);
  assert.equal(dischargeCertifiedInterval(deny, 1, -1), -1);
  const forged = cert("lt", "0", "4", "5", 1, "0".repeat(64));
  assert.equal(dischargeCertifiedInterval(forged, 1, -1), 0);
  assert.equal(mayElideRuntimeTrap(dischargeCertifiedInterval(proof, 1, -1)), true);
  assert.equal(mayElideRuntimeTrap(dischargeCertifiedInterval(overlap, 1, -1)), false);
  assert.equal(mayElideRuntimeTrap(dischargeCertifiedInterval(deny, 1, -1)), false);
  assert.equal(mayElideRuntimeTrap(1, { unproved: true }), false);
});

test("runtimeTrapDisposition and the solver claim never elide an unproved trit", () => {
  for (const verdict of [-128, -2, -1, 0, 1, 2, 1.5, Number.NaN]) {
    assert.equal(runtimeTrapDisposition(verdict) === "elide", verdict === 1);
    assert.equal(runtimeTrapDisposition(verdict) === "error", verdict === -1);
    assert.equal(mayElideRuntimeTrap(verdict), verdict === 1);
    assert.equal(mayElideRuntimeTrap(verdict, { unproved: true }), false);
  }
  assert.equal(runtimeTrapDisposition(0), "keep");
  for (const claim of [-128, -1, 0, 1, 2]) {
    assert.equal(elisionFromSolverClaim(claim), 0);
    assert.equal(dischargeElision(0, claim, 1, 1, -1) === 1, false);
  }
  assert.equal(dischargeElision(1, 1, 1, 1, -1), 1);
  assert.equal(dischargeElision(-1, 1, 1, 1, -1), -1);
  assert.equal(dischargeElision(-1, 2, 1, 1, -1), 0);
  assert.equal(dischargeElision(-1, -128, 1, 1, -1), 0);
});
