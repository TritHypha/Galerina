import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import {
  dischargeElision,
  elisionFromSolverClaim,
  tokenInDomain,
} from "../../../../../packages-ts/galerina-core-compiler/dist/invariant-discharge.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC_PATH = path.join(ROOT, "src", "k3_discharge.fungi");
const WASM_PATH = path.join(ROOT, "wasm", "k3_discharge.wasm");
const WAT_PATH = path.join(ROOT, "wasm", "k3_discharge.wat");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(SRC_PATH, "utf8");
const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const TOKENS = [-1, 0, 1, 2, -128];
const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function compileModule(src) {
  const parsed = L.parseProgram(src, "k3_discharge.fungi", { requireVersionHeader: true });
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

async function mutatedExports(src) {
  const asm = await compileModule(src);
  assert.equal(asm.valid, true);
  const mutated = await WebAssembly.instantiate(asm.wasm, {});
  return mutated.instance.exports;
}

describe("k3_discharge.wasm manifest and rebuild", () => {
  it("matches build-manifest.json SHA-256 hashes", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const fungi = fs.readFileSync(SRC_PATH);
    const wat = fs.readFileSync(WAT_PATH);
    assert.equal(fungi.length, manifest.artifacts["src/k3_discharge.fungi"].bytes);
    assert.equal(sha256(fungi), manifest.artifacts["src/k3_discharge.fungi"].sha256);
    assert.equal(wat.length, manifest.artifacts["wasm/k3_discharge.wat"].bytes);
    assert.equal(sha256(wat), manifest.artifacts["wasm/k3_discharge.wat"].sha256);
    assert.equal(wasmBytes.length, manifest.artifacts["wasm/k3_discharge.wasm"].bytes);
    assert.equal(sha256(wasmBytes), manifest.artifacts["wasm/k3_discharge.wasm"].sha256);
    assert.deepEqual(manifest.exports, ["k6DomainOk", "k6FromSolver", "k6Elide"]);
  });

  it("rebuilds byte-identical wasm", async () => {
    const asm = await compileModule(FUNGI_SRC);
    assert.equal(asm.valid, true);
    assert.equal(Buffer.from(asm.wasm).equals(wasmBytes), true);
  });
});

describe("token gate", () => {
  it("agrees with the TypeScript domain check and never lets a solver claim stand", () => {
    for (const token of TOKENS) {
      assert.equal(ex.k6DomainOk(token), tokenInDomain(token));
      assert.equal(ex.k6FromSolver(token), UNKNOWN);
      assert.equal(elisionFromSolverClaim(token), UNKNOWN);
    }
    assert.equal(ex.k6DomainOk(ALLOW), 1);
    assert.equal(ex.k6DomainOk(UNKNOWN), 1);
    assert.equal(ex.k6DomainOk(DENY), 1);
  });

  it("keeps the one proved cell and refuses out-of-domain input before DENY", () => {
    assert.equal(ex.k6Elide(ALLOW, ALLOW, ALLOW, ALLOW, DENY), ALLOW);
    assert.equal(ex.k6Elide(UNKNOWN, ALLOW, ALLOW, ALLOW, DENY), UNKNOWN);
    assert.equal(ex.k6Elide(DENY, ALLOW, ALLOW, ALLOW, DENY), DENY);
    assert.equal(ex.k6Elide(DENY, 2, ALLOW, ALLOW, DENY), UNKNOWN);
    assert.equal(ex.k6Elide(DENY, -128, ALLOW, ALLOW, DENY), UNKNOWN);
    assert.equal(ex.k6Elide(ALLOW, ALLOW, UNKNOWN, ALLOW, DENY), UNKNOWN);
    assert.equal(ex.k6Elide(ALLOW, ALLOW, ALLOW, UNKNOWN, DENY), UNKNOWN);
    assert.equal(ex.k6Elide(ALLOW, ALLOW, ALLOW, ALLOW, ALLOW), UNKNOWN);
    assert.equal(ex.k6Elide(ALLOW, ALLOW, ALLOW, ALLOW, UNKNOWN), UNKNOWN);
  });
});

describe("typescript twin", () => {
  it("agrees on every cell of the five-token grid and never elides an unproved obligation", () => {
    let cells = 0;
    let allows = 0;
    let badAllow = 0;
    for (const trusted of TOKENS) {
      for (const claim of TOKENS) {
        for (const certBound of TOKENS) {
          for (const rechecked of TOKENS) {
            for (const unproved of TOKENS) {
              const ts = dischargeElision(trusted, claim, certBound, rechecked, unproved);
              const wasm = ex.k6Elide(trusted, claim, certBound, rechecked, unproved);
              assert.equal(wasm, ts);
              const proved = trusted === ALLOW && claim === ALLOW && certBound === ALLOW && rechecked === ALLOW && unproved === DENY;
              if (ts === ALLOW && !proved) badAllow += 1;
              if (wasm === ALLOW && !proved) badAllow += 1;
              if (proved && ts !== ALLOW) badAllow += 1;
              if (ts === ALLOW) allows += 1;
              cells += 1;
            }
          }
        }
      }
    }
    assert.equal(cells, 3125);
    assert.equal(allows, 1);
    assert.equal(badAllow, 0);
  });
});

describe("anti-vacuity mutants", () => {
  const mutants = [
    {
      name: "elide a trap on UNKNOWN",
      find: "if trusted == 0 { return 0 }",
      replace: "if trusted == 0 { return 1 }",
      probe: (exp) => assert.equal(exp.k6Elide(0, 1, 1, 1, -1), 0),
    },
    {
      name: "accept a forged or mismatched certificate",
      find: "if certBound != 1 { return 0 }",
      replace: "if certBound != 1 { return 1 }",
      probe: (exp) => assert.equal(exp.k6Elide(1, 1, 0, 1, -1), 0),
    },
    {
      name: "let the untrusted solver answer stand without re-check",
      find: "if rechecked != 1 { return 0 }",
      replace: "if rechecked != 1 { return 1 }",
      probe: (exp) => assert.equal(exp.k6Elide(1, 1, 1, 0, -1), 0),
    },
    {
      name: "treat -1 as safe",
      find: "if trusted == -1 { return -1 }",
      replace: "if trusted == -1 { return 1 }",
      probe: (exp) => assert.equal(exp.k6Elide(-1, 1, 1, 1, -1), -1),
    },
    {
      name: "add an unproved bypass",
      find: "if unproved == 1 { return 0 }",
      replace: "if unproved == 1 { return 1 }",
      probe: (exp) => assert.equal(exp.k6Elide(1, 1, 1, 1, 1), 0),
    },
  ];

  for (const mutant of mutants) {
    it(`catches ${mutant.name}`, async () => {
      assert.equal(FUNGI_SRC.split(mutant.find).length - 1, 1, mutant.name);
      mutant.probe(ex);
      const mutated = await mutatedExports(FUNGI_SRC.replace(mutant.find, mutant.replace));
      assert.throws(() => mutant.probe(mutated), mutant.name);
    });
  }
});
