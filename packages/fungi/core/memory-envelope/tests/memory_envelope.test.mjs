import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC_PATH = path.join(ROOT, "src", "memory_envelope.fungi");
const WASM_PATH = path.join(ROOT, "wasm", "memory_envelope.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const FUNGI_SRC = fs.readFileSync(SRC_PATH, "utf8");

const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const ALLOW = 1;
const UNKNOWN = 0;
const DENY = -1;
const BOUNDARY = [0, 1, -1, 2, -2, -128, 2147483647, -2147483648];

function evidenceOk(v) {
  return v === 0 || v === 1;
}

function idOk(v) {
  return v >= 1;
}

function domainOk(v) {
  return v === -1 || v === 0 || v === 1;
}

function refAnd(a, b) {
  if (!domainOk(a) || !domainOk(b)) return UNKNOWN;
  if (a === DENY || b === DENY) return DENY;
  if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
  return ALLOW;
}

function refIdentity(owner, expectedOwner, alloc, expectedAlloc, generation, expectedGeneration, maxGeneration, evidence) {
  if (!evidenceOk(evidence) || evidence !== ALLOW) return UNKNOWN;
  if (![owner, expectedOwner, alloc, expectedAlloc, generation, expectedGeneration, maxGeneration].every(idOk)) return UNKNOWN;
  if (generation > maxGeneration || expectedGeneration > maxGeneration) return DENY;
  if (owner !== expectedOwner || alloc !== expectedAlloc || generation !== expectedGeneration) return DENY;
  return ALLOW;
}

function refNext(owner, expectedOwner, alloc, expectedAlloc, generation, maxGeneration, evidence) {
  if (!evidenceOk(evidence) || evidence !== ALLOW) return UNKNOWN;
  if (![owner, expectedOwner, alloc, expectedAlloc, generation, maxGeneration].every(idOk)) return UNKNOWN;
  if (owner !== expectedOwner || alloc !== expectedAlloc) return DENY;
  if (generation >= maxGeneration) return DENY;
  return ALLOW;
}

function refChunk(chunkBytes, usedBytes, maxBytes, activeChunks, maxChunks, evidence) {
  if (!evidenceOk(evidence) || evidence !== ALLOW) return UNKNOWN;
  if (chunkBytes < 1 || usedBytes < 0 || maxBytes < 1 || activeChunks < 0 || maxChunks < 1) return UNKNOWN;
  if (usedBytes > maxBytes) return DENY;
  if (chunkBytes > maxBytes - usedBytes) return DENY;
  if (activeChunks >= maxChunks) return DENY;
  return ALLOW;
}

function refEnvelope(childMem, parentMem, childFuel, parentFuel, childSteps, parentSteps, evidence) {
  if (!evidenceOk(evidence) || evidence !== ALLOW) return UNKNOWN;
  if ([childMem, parentMem, childFuel, parentFuel, childSteps, parentSteps].some((v) => v < 0)) return UNKNOWN;
  if (childMem > parentMem || childFuel > parentFuel || childSteps > parentSteps) return DENY;
  return ALLOW;
}

function refCancel(cancelRequested, workerActive) {
  if (cancelRequested < 0 || cancelRequested > 1 || workerActive < 0 || workerActive > 1) return UNKNOWN;
  if (cancelRequested === 1 || workerActive === 1) return DENY;
  return ALLOW;
}

function refAdmit(identityV, chunkV, envelopeV, cancelRequested, workerActive, evidence) {
  if (!domainOk(identityV) || !domainOk(chunkV) || !domainOk(envelopeV)) return UNKNOWN;
  if (cancelRequested < 0 || cancelRequested > 1 || workerActive < 0 || workerActive > 1) return UNKNOWN;
  if (!evidenceOk(evidence)) return UNKNOWN;
  const joined = refAnd(refAnd(identityV, chunkV), refAnd(envelopeV, refCancel(cancelRequested, workerActive)));
  if (evidence === 0) return refAnd(UNKNOWN, joined);
  return joined;
}

function compileModule(src) {
  const parsed = L.parseProgram(src, "memory_envelope.fungi", { requireVersionHeader: true });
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

describe("memory_envelope.wasm manifest and rebuild", () => {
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

describe("M03 identity", () => {
  it("allows a matching identity at and below the ceiling and denies mismatch", () => {
    assert.equal(ex.k3MemIdentity(1, 1, 1, 1, 1, 1, 4, 1), ALLOW);
    assert.equal(ex.k3MemIdentity(1, 1, 1, 1, 4, 4, 4, 1), ALLOW);
    assert.equal(ex.k3MemIdentity(2, 1, 1, 1, 1, 1, 4, 1), DENY);
    assert.equal(ex.k3MemIdentity(1, 1, 3, 1, 1, 1, 4, 1), DENY);
    assert.equal(ex.k3MemIdentity(1, 1, 1, 1, 2, 1, 4, 1), DENY);
    assert.equal(ex.k3MemIdentity(1, 1, 1, 1, 5, 5, 4, 1), DENY);
  });

  it("refuses the next generation at the ceiling and does not wrap", () => {
    assert.equal(ex.k3MemIdentityNext(1, 1, 1, 1, 3, 4, 1), ALLOW);
    assert.equal(ex.k3MemIdentityNext(1, 1, 1, 1, 4, 4, 1), DENY);
    assert.equal(ex.k3MemIdentityNext(1, 1, 1, 1, 2147483647, 2147483647, 1), DENY);
    assert.equal(ex.k3MemIdentityNext(2, 1, 1, 1, 1, 4, 1), DENY);
  });

  it("returns UNKNOWN for missing evidence and non-positive identity tokens", () => {
    assert.equal(ex.k3MemIdentity(1, 1, 1, 1, 1, 1, 4, 0), UNKNOWN);
    assert.equal(ex.k3MemIdentity(0, 1, 1, 1, 1, 1, 4, 1), UNKNOWN);
    assert.equal(ex.k3MemIdentity(-128, -128, 1, 1, 1, 1, 4, 1), UNKNOWN);
    assert.equal(ex.k3MemIdentityNext(1, 1, 1, 1, 1, 4, 0), UNKNOWN);
    assert.equal(ex.k3MemIdTokenOk(-2147483648), UNKNOWN);
    assert.equal(ex.k3MemIdTokenOk(0), UNKNOWN);
    assert.equal(ex.k3MemIdTokenOk(1), ALLOW);
  });
});

describe("W06 chunk ceiling", () => {
  it("allows a chunk that fits and denies byte or count overshoot", () => {
    assert.equal(ex.k3MemChunk(1, 0, 10, 0, 2, 1), ALLOW);
    assert.equal(ex.k3MemChunk(10, 0, 10, 1, 2, 1), ALLOW);
    assert.equal(ex.k3MemChunk(1, 10, 10, 0, 2, 1), DENY);
    assert.equal(ex.k3MemChunk(11, 0, 10, 0, 2, 1), DENY);
    assert.equal(ex.k3MemChunk(1, 11, 10, 0, 2, 1), DENY);
    assert.equal(ex.k3MemChunk(1, 0, 10, 2, 2, 1), DENY);
  });

  it("returns UNKNOWN for invalid accounting", () => {
    assert.equal(ex.k3MemChunk(1, 0, 10, 0, 2, 0), UNKNOWN);
    assert.equal(ex.k3MemChunk(0, 0, 10, 0, 2, 1), UNKNOWN);
    assert.equal(ex.k3MemChunk(1, -1, 10, 0, 2, 1), UNKNOWN);
    assert.equal(ex.k3MemChunk(1, 0, 0, 0, 2, 1), UNKNOWN);
    assert.equal(ex.k3MemChunk(1, 0, 10, -1, 2, 1), UNKNOWN);
    assert.equal(ex.k3MemChunk(1, 0, 10, 0, 0, 1), UNKNOWN);
  });
});

describe("W08 envelope and cancel", () => {
  it("allows equal or tighter children and denies a widen", () => {
    assert.equal(ex.k3MemEnvelope(1, 2, 1, 2, 1, 2, 1), ALLOW);
    assert.equal(ex.k3MemEnvelope(2, 2, 2, 2, 2, 2, 1), ALLOW);
    assert.equal(ex.k3MemEnvelope(0, 0, 0, 0, 0, 0, 1), ALLOW);
    assert.equal(ex.k3MemEnvelope(3, 2, 1, 2, 1, 2, 1), DENY);
    assert.equal(ex.k3MemEnvelope(1, 2, 3, 2, 1, 2, 1), DENY);
    assert.equal(ex.k3MemEnvelope(1, 2, 1, 2, 3, 2, 1), DENY);
  });

  it("withholds on decided cancel or an active worker", () => {
    assert.equal(ex.k3MemCancel(0, 0), ALLOW);
    assert.equal(ex.k3MemCancel(1, 0), DENY);
    assert.equal(ex.k3MemCancel(0, 1), DENY);
    assert.equal(ex.k3MemCancel(1, 1), DENY);
    assert.equal(ex.k3MemCancel(2, 0), UNKNOWN);
    assert.equal(ex.k3MemCancel(0, -128), UNKNOWN);
    assert.equal(ex.k3MemEnvelope(1, 2, 1, 2, 1, 2, 0), UNKNOWN);
    assert.equal(ex.k3MemEnvelope(-1, 2, 1, 2, 1, 2, 1), UNKNOWN);
  });
});

describe("composed admission", () => {
  it("allows only the decided happy path and lets DENY dominate UNKNOWN", () => {
    assert.equal(ex.k3MemAdmit(ALLOW, ALLOW, ALLOW, 0, 0, 1), ALLOW);
    assert.equal(ex.k3MemAdmit(DENY, UNKNOWN, ALLOW, 0, 0, 1), DENY);
    assert.equal(ex.k3MemAdmit(UNKNOWN, UNKNOWN, UNKNOWN, 0, 0, 1), UNKNOWN);
    assert.equal(ex.k3MemAdmit(DENY, ALLOW, ALLOW, 0, 0, 0), DENY);
    assert.equal(ex.k3MemAdmit(ALLOW, ALLOW, ALLOW, 0, 0, 0), UNKNOWN);
    assert.equal(ex.k3MemAdmit(ALLOW, ALLOW, ALLOW, 1, 0, 1), DENY);
    assert.equal(ex.k3MemAdmit(ALLOW, ALLOW, ALLOW, 0, 1, 1), DENY);
    assert.equal(ex.k3MemAdmit(DENY, ALLOW, ALLOW, 0, 0, 2), UNKNOWN);
    assert.equal(ex.k3MemAnd(DENY, UNKNOWN), DENY);
    assert.equal(ex.k3MemAnd(UNKNOWN, UNKNOWN), UNKNOWN);
  });
});

describe("adversarial boundary grid", () => {
  it("locks identity owner, generation, ceiling, and evidence cells", () => {
    let allows = 0;
    let checked = 0;
    for (const owner of BOUNDARY) {
      for (const expectedOwner of BOUNDARY) {
        for (const generation of BOUNDARY) {
          for (const expectedGeneration of BOUNDARY) {
            for (const maxGeneration of BOUNDARY) {
              for (const evidence of BOUNDARY) {
                const got = ex.k3MemIdentity(owner, expectedOwner, 1, 1, generation, expectedGeneration, maxGeneration, evidence);
                const want = refIdentity(owner, expectedOwner, 1, 1, generation, expectedGeneration, maxGeneration, evidence);
                assert.equal(got, want);
                assert.ok(got === ALLOW || got === UNKNOWN || got === DENY);
                if (got === ALLOW) allows += 1;
                checked += 1;
              }
            }
          }
        }
      }
    }
    assert.equal(checked, 262144);
    assert.equal(allows, 18);
  });

  it("locks alloc-id identity cells", () => {
    let allows = 0;
    for (const alloc of BOUNDARY) {
      for (const expectedAlloc of BOUNDARY) {
        for (const generation of BOUNDARY) {
          for (const maxGeneration of BOUNDARY) {
            for (const evidence of BOUNDARY) {
              const got = ex.k3MemIdentity(1, 1, alloc, expectedAlloc, generation, generation, maxGeneration, evidence);
              assert.equal(got, refIdentity(1, 1, alloc, expectedAlloc, generation, generation, maxGeneration, evidence));
              if (got === ALLOW) allows += 1;
            }
          }
        }
      }
    }
    assert.equal(allows, 18);
  });

  it("locks next-generation exhaustion cells", () => {
    let allows = 0;
    for (const generation of BOUNDARY) {
      for (const maxGeneration of BOUNDARY) {
        for (const evidence of BOUNDARY) {
          const got = ex.k3MemIdentityNext(1, 1, 1, 1, generation, maxGeneration, evidence);
          const want = refNext(1, 1, 1, 1, generation, maxGeneration, evidence);
          assert.equal(got, want);
          if (got === ALLOW) allows += 1;
        }
      }
    }
    assert.equal(allows, 3);
  });

  it("locks the chunk grid", () => {
    let allows = 0;
    let checked = 0;
    for (const chunkBytes of BOUNDARY) {
      for (const usedBytes of BOUNDARY) {
        for (const maxBytes of BOUNDARY) {
          for (const activeChunks of BOUNDARY) {
            for (const maxChunks of BOUNDARY) {
              for (const evidence of BOUNDARY) {
                const got = ex.k3MemChunk(chunkBytes, usedBytes, maxBytes, activeChunks, maxChunks, evidence);
                assert.equal(got, refChunk(chunkBytes, usedBytes, maxBytes, activeChunks, maxChunks, evidence));
                assert.ok(got === ALLOW || got === UNKNOWN || got === DENY);
                if (got === ALLOW) allows += 1;
                checked += 1;
              }
            }
          }
        }
      }
    }
    assert.equal(checked, 262144);
    assert.ok(allows > 0);
    assert.equal(ex.k3MemChunk(2, 0, 2, 0, 2, 1), ALLOW);
  });

  it("locks the envelope grid", () => {
    let badAllows = 0;
    let checked = 0;
    for (const childMem of BOUNDARY) {
      for (const parentMem of BOUNDARY) {
        for (const childFuel of BOUNDARY) {
          for (const parentFuel of BOUNDARY) {
            for (const childSteps of BOUNDARY) {
              for (const parentSteps of BOUNDARY) {
                for (const evidence of BOUNDARY) {
                  const got = ex.k3MemEnvelope(childMem, parentMem, childFuel, parentFuel, childSteps, parentSteps, evidence);
                  const want = refEnvelope(childMem, parentMem, childFuel, parentFuel, childSteps, parentSteps, evidence);
                  assert.equal(got, want);
                  if (got === ALLOW && want !== ALLOW) badAllows += 1;
                  checked += 1;
                }
              }
            }
          }
        }
      }
    }
    assert.equal(checked, 2097152);
    assert.equal(badAllows, 0);
  });

  it("locks the admission grid", () => {
    let allows = 0;
    let checked = 0;
    for (const identityV of BOUNDARY) {
      for (const chunkV of BOUNDARY) {
        for (const envelopeV of BOUNDARY) {
          for (const cancelRequested of BOUNDARY) {
            for (const workerActive of BOUNDARY) {
              for (const evidence of BOUNDARY) {
                const got = ex.k3MemAdmit(identityV, chunkV, envelopeV, cancelRequested, workerActive, evidence);
                const want = refAdmit(identityV, chunkV, envelopeV, cancelRequested, workerActive, evidence);
                assert.equal(got, want);
                assert.ok(got === ALLOW || got === UNKNOWN || got === DENY);
                if (got === ALLOW) allows += 1;
                checked += 1;
              }
            }
          }
        }
      }
    }
    assert.equal(checked, 262144);
    assert.equal(allows, 1);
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
      name: "drop the ownerEpoch match check",
      find: "if expectedGeneration > maxGeneration { return -1 }\n  if ownerEpoch != expectedOwnerEpoch { return -1 }",
      replace: "if expectedGeneration > maxGeneration { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemIdentity(2, 1, 1, 1, 1, 1, 4, 1), DENY),
    },
    {
      name: "drop the allocId match check",
      find: "if ownerEpoch != expectedOwnerEpoch { return -1 }\n  if allocId != expectedAllocId { return -1 }\n  if generation != expectedGeneration { return -1 }",
      replace: "if ownerEpoch != expectedOwnerEpoch { return -1 }\n  if generation != expectedGeneration { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemIdentity(1, 1, 3, 1, 1, 1, 4, 1), DENY),
    },
    {
      name: "drop the generation match check",
      find: "if allocId != expectedAllocId { return -1 }\n  if generation != expectedGeneration { return -1 }",
      replace: "if allocId != expectedAllocId { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemIdentity(1, 1, 1, 1, 2, 1, 4, 1), DENY),
    },
    {
      name: "drop generation exhaustion refusal",
      find: "if generation >= maxGeneration { return -1 }",
      replace: "if generation > maxGeneration { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemIdentityNext(1, 1, 1, 1, 4, 4, 1), DENY),
    },
    {
      name: "drop the chunk byte ceiling",
      find: "if chunkBytes > roomBytes { return -1 }",
      replace: "if chunkBytes < 0 { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemChunk(11, 0, 10, 0, 2, 1), DENY),
    },
    {
      name: "drop the maxChunks ceiling",
      find: "if activeChunks >= maxChunks { return -1 }",
      replace: "if activeChunks > maxChunks { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemChunk(1, 0, 10, 2, 2, 1), DENY),
    },
    {
      name: "allow a child envelope to widen its parent",
      find: "if childMem > parentMem { return -1 }\n  if childFuel > parentFuel { return -1 }\n  if childSteps > parentSteps { return -1 }",
      replace: "if childMem < 0 { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemEnvelope(3, 2, 1, 2, 1, 2, 1), DENY),
    },
    {
      name: "drop cancel withholding",
      find: "if cancelRequested == 1 { return -1 }",
      replace: "if cancelRequested == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemCancel(1, 0), DENY),
    },
    {
      name: "drop active-worker cancel withholding",
      find: "if workerActiveOnCancel == 1 { return -1 }",
      replace: "if workerActiveOnCancel == 3 { return -1 }",
      probe: (exp) => assert.equal(exp.k3MemCancel(0, 1), DENY),
    },
    {
      name: "replace Kleene AND with OR",
      find: "let joined: Int = k3MemAnd(k3MemAnd(identityV, chunkV), k3MemAnd(envelopeV, cancelV))",
      replace: "let joined: Int = k3MemOr(k3MemOr(identityV, chunkV), k3MemOr(envelopeV, cancelV))",
      probe: (exp) => assert.equal(exp.k3MemAdmit(DENY, UNKNOWN, ALLOW, 0, 0, 1), DENY),
    },
    {
      name: "widen K3 domain bounds so 2 and wire -128 are in domain",
      find: "if v > 1 { return 0 }\n  if v < -1 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < -128 { return 0 }",
      probe: (exp) => assert.equal(exp.k3MemAnd(-128, ALLOW), UNKNOWN),
    },
    {
      name: "widen evidence bounds so 2 counts as fresh evidence",
      find: "if v > 1 { return 0 }\n  if v < 0 { return 0 }",
      replace: "if v > 2 { return 0 }\n  if v < 0 { return 0 }",
      probe: (exp) => assert.equal(exp.k3MemIdentity(1, 1, 1, 1, 1, 1, 4, 2), UNKNOWN),
    },
    {
      name: "drop positive identity-token checks so wire -128 matches",
      find: "if v < 1 { return 0 }",
      replace: "if v < -128 { return 0 }",
      probe: (exp) => assert.equal(exp.k3MemIdentity(-128, -128, -128, -128, -128, -128, -128, 1), UNKNOWN),
    },
  ];

  for (const mutant of mutants) {
    it(`catches ${mutant.name}`, async () => {
      assert.equal(FUNGI_SRC.split(mutant.find).length - 1, 1, `anchor count for ${mutant.name}`);
      const mutatedSrc = FUNGI_SRC.replace(mutant.find, mutant.replace);
      assert.notEqual(mutatedSrc, FUNGI_SRC);
      const mutated = await mutatedExports(mutatedSrc);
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
