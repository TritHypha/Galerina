// host/index.mjs - Slice 85 always-on post-optimization GIR v2 rewrite validator
// and unforgeable VerifiedUnit backend admission gate (Blood Recommendation #3).
// Zero legacy-TS imports, 0 JS regexes, 0 JS Set/Map, pinned zero-import WASM.
import crypto from "node:crypto";
import fs from "node:fs";
import { isProxy } from "node:util/types";

export const POST_OPT_GIR_VALIDATOR_WASM_PIN = Object.freeze({
  bytes: 1562,
  sha256: "285537beff8f4b04036b21188f3479d7b322b58cc8ba85a6728eadfa9ab47552",
  imports: 0,
});

const PINS = Object.freeze({
  "src/post_opt_gir_validator.fungi": "5f8b8b8a8b5313d48c0100e09efd986fec0b64127956f219d918897e4bcfe511",
  "wasm/post_opt_gir_validator.wat": "480cbc2d18391e3ce19218957f4eb46fbea26da9239f5b2934c752aaca5e1909",
  "wasm/post_opt_gir_validator.wasm": POST_OPT_GIR_VALIDATOR_WASM_PIN.sha256,
});

export const SLIDE_VOK_GIR_V2_HANDOFF_SCHEMA = "galerina.slide-vok.gir-v2-handoff.v1";

export const INTERVAL_CERTIFICATE_V2_BOUND_SCHEMA = "galerina.k3.interval-certificate.v2.bound";

export const VERIFIED_UNIT_SCHEMA = "galerina.gir-v2.verified-unit.v1";

export const POST_OPT_WITNESS_KIND = Object.freeze({
  UNKNOWN: 0,
  SROA: 1,
  JUMP_TO_MATCH: 2,
  BYTE_LOAD_MERGE: 3,
  INLINE: 4,
  BRANCH_NARROWING: 5,
  IDENTITY: 6,
});

const WITNESS_KIND_BY_NAME = Object.create(null);
WITNESS_KIND_BY_NAME.sroa = POST_OPT_WITNESS_KIND.SROA;
WITNESS_KIND_BY_NAME.jump_to_match = POST_OPT_WITNESS_KIND.JUMP_TO_MATCH;
WITNESS_KIND_BY_NAME.byte_load_merge = POST_OPT_WITNESS_KIND.BYTE_LOAD_MERGE;
WITNESS_KIND_BY_NAME.inline = POST_OPT_WITNESS_KIND.INLINE;
WITNESS_KIND_BY_NAME.branch_narrowing = POST_OPT_WITNESS_KIND.BRANCH_NARROWING;
WITNESS_KIND_BY_NAME.identity = POST_OPT_WITNESS_KIND.IDENTITY;
export const POST_OPT_WITNESS_KIND_BY_NAME = Object.freeze(WITNESS_KIND_BY_NAME);

export const VERIFIED_UNIT_BACKEND = Object.freeze({
  UNKNOWN: 0,
  WASM_STANDALONE: 1,
  CRANELIFT_AOT: 2,
  GIR: 3,
  SLIDE: 4,
  LYTH_WEAVER: 5,
  INTERPRETER: 6,
  CHECK_ONLY: 7,
});

const BACKEND_BY_NAME = Object.create(null);
BACKEND_BY_NAME["wasm-standalone"] = VERIFIED_UNIT_BACKEND.WASM_STANDALONE;
BACKEND_BY_NAME["cranelift-aot"] = VERIFIED_UNIT_BACKEND.CRANELIFT_AOT;
BACKEND_BY_NAME.gir = VERIFIED_UNIT_BACKEND.GIR;
BACKEND_BY_NAME.slide = VERIFIED_UNIT_BACKEND.SLIDE;
BACKEND_BY_NAME["lyth-weaver"] = VERIFIED_UNIT_BACKEND.LYTH_WEAVER;
BACKEND_BY_NAME.interpreter = VERIFIED_UNIT_BACKEND.INTERPRETER;
BACKEND_BY_NAME["check-only"] = VERIFIED_UNIT_BACKEND.CHECK_ONLY;
export const VERIFIED_UNIT_BACKEND_BY_NAME = Object.freeze(BACKEND_BY_NAME);

const VALID_V2_FAMILIES = Object.create(null);
VALID_V2_FAMILIES.region_cap = true;
VALID_V2_FAMILIES.k3_control = true;
VALID_V2_FAMILIES.refined_arith_bitops = true;
VALID_V2_FAMILIES.ct_pq = true;
VALID_V2_FAMILIES.budget_hw = true;
VALID_V2_FAMILIES.simd_hw = true;
VALID_V2_FAMILIES.link_table = true;

const VALID_OWNERSHIP_STATES = Object.create(null);
VALID_OWNERSHIP_STATES.maybe = true;
VALID_OWNERSHIP_STATES.init = true;
VALID_OWNERSHIP_STATES.uninit = true;
VALID_OWNERSHIP_STATES.moved = true;

// Per-process ephemeral HMAC key for unforgeable VerifiedUnit tokens.
const PROCESS_UNIT_HMAC_KEY = crypto.randomBytes(32);

function sha256Hex(bytesOrStr) {
  return crypto.createHash("sha256").update(bytesOrStr).digest("hex");
}

function fail(reason) {
  throw new Error("post-opt-gir-validator: " + reason);
}

function isPlainRecord(v) {
  if (v === null || typeof v !== "object" || Array.isArray(v) || isProxy(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isK3(v) {
  return v === 1 || v === 0 || v === -1;
}

function isValidSha256Prefixed(s) {
  if (typeof s !== "string" || !s.startsWith("sha256:") || s.length !== 71) return false;
  for (let i = 7; i < 71; i++) {
    const c = s.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return false;
  }
  return true;
}

function makeDiagnostic(code, message, file, severity = "error") {
  return Object.freeze({
    code,
    severity,
    message,
    file: typeof file === "string" && file.length > 0 ? file : "input.fungi",
  });
}

// --- Pinned zero-import WASM loader (no cached authorization) ---

export function loadPostOptGirValidatorPolicy() {
  const captured = Object.create(null);
  const pinEntries = Object.entries(PINS);
  for (let i = 0; i < pinEntries.length; i++) {
    const [relPath, expectedSha] = pinEntries[i];
    const url = new URL("../" + relPath, import.meta.url);
    const bytes = fs.readFileSync(url);
    if (sha256Hex(bytes) !== expectedSha) {
      fail("artifact digest mismatch for " + relPath);
    }
    captured[relPath] = bytes;
  }
  const wasmBytes = captured["wasm/post_opt_gir_validator.wasm"];
  if (wasmBytes.length !== POST_OPT_GIR_VALIDATOR_WASM_PIN.bytes) {
    fail("wasm byte length mismatch");
  }
  if (!WebAssembly.validate(wasmBytes)) {
    fail("wasm binary failed WebAssembly.validate");
  }
  const mod = new WebAssembly.Module(wasmBytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    fail("wasm binary must have zero imports");
  }
  const inst = new WebAssembly.Instance(mod, {});
  const exp = inst.exports;
  const required = [
    "pogvExitK3",
    "pogvAndK3",
    "pogvWitnessKindK3",
    "pogvStructuralPreservationK3",
    "pogvSecurityInvariantPreservationK3",
    "pogvWitnessSoundnessK3",
    "pogvPostOptPairGateK3",
    "pogvVerifiedUnitMintK3",
    "pogvBackendAdmissionGateK3",
    "pogvBoundBackendGateK3",
    "pogvCfgGuardPlacementK3",
    "pogvIntervalCertBindingK3",
    "pogvSecurityInvariantV2K3",
    "pogvFullBlockLoweringGateK3",
    "pogvSlideVokAdmissionGateK3",
  ];
  for (let i = 0; i < required.length; i++) {
    if (typeof exp[required[i]] !== "function") {
      fail("missing required WASM export " + required[i]);
    }
  }
  return Object.freeze({
    pogvExitK3: exp.pogvExitK3,
    pogvAndK3: exp.pogvAndK3,
    pogvWitnessKindK3: exp.pogvWitnessKindK3,
    pogvStructuralPreservationK3: exp.pogvStructuralPreservationK3,
    pogvSecurityInvariantPreservationK3: exp.pogvSecurityInvariantPreservationK3,
    pogvWitnessSoundnessK3: exp.pogvWitnessSoundnessK3,
    pogvPostOptPairGateK3: exp.pogvPostOptPairGateK3,
    pogvVerifiedUnitMintK3: exp.pogvVerifiedUnitMintK3,
    pogvBackendAdmissionGateK3: exp.pogvBackendAdmissionGateK3,
    pogvBoundBackendGateK3: exp.pogvBoundBackendGateK3,
    pogvCfgGuardPlacementK3: exp.pogvCfgGuardPlacementK3,
    pogvIntervalCertBindingK3: exp.pogvIntervalCertBindingK3,
    pogvSecurityInvariantV2K3: exp.pogvSecurityInvariantV2K3,
    pogvFullBlockLoweringGateK3: exp.pogvFullBlockLoweringGateK3,
    pogvSlideVokAdmissionGateK3: exp.pogvSlideVokAdmissionGateK3,
  });
}

// --- Deterministic canonical hashing (0 regexes, 0 Set/Map) ---

function isSnapshotIterable(v) {
  return (
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    typeof v[Symbol.iterator] === "function" &&
    typeof v.get === "function" &&
    typeof v.size === "number"
  );
}

function canonicalizeValue(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const arr = [];
    for (let i = 0; i < value.length; i++) {
      arr.push(canonicalizeValue(value[i]));
    }
    return arr;
  }
  if (isSnapshotIterable(value)) {
    const entries = [];
    for (const pair of value) {
      if (Array.isArray(pair) && pair.length >= 2) {
        entries.push([String(pair[0]), canonicalizeValue(pair[1])]);
      }
    }
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const plain = {};
    for (let i = 0; i < entries.length; i++) {
      plain[entries[i][0]] = entries[i][1];
    }
    return plain;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out[k] = canonicalizeValue(value[k]);
  }
  return out;
}

export function computeCanonicalGirV2Digest(girV2) {
  if (!girV2 || typeof girV2 !== "object" || Array.isArray(girV2) || isProxy(girV2)) {
    return "";
  }
  const copy = canonicalizeValue(girV2);
  delete copy.generatedAt;
  delete copy.girHash;
  if (Array.isArray(copy.linkTable)) {
    copy.linkTable = [...copy.linkTable].sort((a, b) => {
      const ka = String(a?.digest ?? a?.name ?? "");
      const kb = String(b?.digest ?? b?.name ?? "");
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  if (Array.isArray(copy.regions)) {
    copy.regions = [...copy.regions].sort((a, b) => {
      const ka = String(a?.id ?? a?.name ?? "");
      const kb = String(b?.id ?? b?.name ?? "");
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  return "sha256:" + sha256Hex(JSON.stringify(canonicalizeValue(copy)));
}

function canonicalDigest(obj) {
  return "sha256:" + sha256Hex(JSON.stringify(canonicalizeValue(obj)));
}

// --- Built-in GIR v2 structural & budget invariant checks ---

function validateV2NodeList(list) {
  if (list === undefined) return 1;
  if (!Array.isArray(list)) return -1;
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (!n || typeof n !== "object" || Array.isArray(n) || isProxy(n)) return -1;
    if (typeof n.family === "string" && !VALID_V2_FAMILIES[n.family]) return -1;
    if (n.opcode !== undefined && (typeof n.opcode !== "string" || n.opcode.length === 0)) return -1;
  }
  return 1;
}

function validateBudgetObject(env) {
  if (!env || typeof env !== "object" || Array.isArray(env) || isProxy(env)) return -1;
  const numFields = [
    "fuel",
    "memBytes",
    "tempResumeC",
    "tempPauseC",
    "tempHardStopC",
    "cpuCapPct",
    "telemetryMaxAgeMs",
  ];
  for (let i = 0; i < numFields.length; i++) {
    const k = numFields[i];
    const v = env[k];
    if (typeof v !== "number" || !Number.isFinite(v) || !Number.isInteger(v) || v < 0) return -1;
  }
  if (env.tempResumeC > env.tempPauseC || env.tempPauseC > env.tempHardStopC) return -1;
  if (env.cpuCapPct < 1 || env.cpuCapPct > 100) return -1;
  return 1;
}

function validateGirV2BasicK3(gir) {
  if (gir === undefined || gir === null) return 0;
  if (typeof gir !== "object" || Array.isArray(gir) || isProxy(gir)) return -1;
  if (gir.schemaVersion !== "fungi.gir.v2") return -1;
  if (!Array.isArray(gir.flows) || !Array.isArray(gir.entryPoints)) return -1;
  if (!Array.isArray(gir.regions) || !Array.isArray(gir.linkTable)) return -1;
  if (validateBudgetObject(gir.budgetEnvelope) !== 1) return -1;
  if (validateV2NodeList(gir.v2Nodes) !== 1) return -1;
  for (let i = 0; i < gir.flows.length; i++) {
    const f = gir.flows[i];
    if (!f || typeof f !== "object" || Array.isArray(f) || isProxy(f)) return -1;
    if (typeof f.name !== "string" || f.name.length === 0) return -1;
    if (!f.effects || (f.effects.status !== "compliant" && f.effects.status !== "violation")) return -1;
    if (validateV2NodeList(f.v2Nodes) !== 1) return -1;
  }
  return 1;
}

// --- Structural, signature, contract, effect, and CFG preservation ---

function sameCanonical(a, b) {
  return JSON.stringify(canonicalizeValue(a)) === JSON.stringify(canonicalizeValue(b));
}

function checkStructuralPreservation(before, after, witnesses, diagnostics, file) {
  if (before.flows.length !== after.flows.length) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 changed flow count.", file));
    return { sigMatchK3: -1, contractMatchK3: -1, effectMatchK3: -1, blockGraphK3: -1 };
  }
  if (!sameCanonical(before.entryPoints, after.entryPoints)) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 altered entryPoints.", file));
    return { sigMatchK3: -1, contractMatchK3: 1, effectMatchK3: 1, blockGraphK3: 1 };
  }

  let sigMatchK3 = 1;
  let contractMatchK3 = 1;
  let effectMatchK3 = 1;
  let blockGraphK3 = 1;

  // Build lookup of flows that have jump_to_match or inline witnesses (allowed to adjust CFG blocks).
  const cfgWitnessedFlows = Object.create(null);
  if (Array.isArray(witnesses)) {
    for (let i = 0; i < witnesses.length; i++) {
      const w = witnesses[i];
      if (w && (w.kind === "jump_to_match" || w.kind === "inline") && typeof w.flow === "string") {
        cfgWitnessedFlows[w.flow] = true;
      }
    }
  }

  for (let i = 0; i < before.flows.length; i++) {
    const fb = before.flows[i];
    const fa = after.flows[i];
    if (
      fb.name !== fa.name ||
      fb.qualifier !== fa.qualifier ||
      fb.governancePosture !== fa.governancePosture ||
      !sameCanonical(fb.params ?? [], fa.params ?? []) ||
      !sameCanonical(fb.returnType ?? null, fa.returnType ?? null)
    ) {
      sigMatchK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 altered flow signature or qualifier for " + fb.name + ".", file),
      );
    }

    if (
      !sameCanonical(fb.contracts ?? null, fa.contracts ?? null) ||
      !sameCanonical(fb.preconditions ?? null, fa.preconditions ?? null) ||
      !sameCanonical(fb.postconditions ?? null, fa.postconditions ?? null) ||
      !sameCanonical(fb.invariants ?? null, fa.invariants ?? null)
    ) {
      contractMatchK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 altered or dropped contracts for " + fb.name + ".", file),
      );
    }

    if (
      fb.allowedEffectsMask !== fa.allowedEffectsMask ||
      !sameCanonical(fb.effects ?? null, fa.effects ?? null) ||
      !sameCanonical(fb.capabilities ?? null, fa.capabilities ?? null)
    ) {
      effectMatchK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 altered effect envelope or capabilities for " + fb.name + ".", file),
      );
    }

    // Block/CFG preservation for flows carrying explicit basic blocks.
    if (Array.isArray(fb.blocks) || Array.isArray(fa.blocks)) {
      if (!Array.isArray(fb.blocks) || !Array.isArray(fa.blocks)) {
        blockGraphK3 = -1;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 dropped or fabricated CFG blocks for " + fb.name + ".", file));
      } else if (!cfgWitnessedFlows[fb.name]) {
        if (fb.blocks.length !== fa.blocks.length) {
          blockGraphK3 = -1;
          diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 changed block count without CFG witness for " + fb.name + ".", file));
        } else {
          for (let b = 0; b < fb.blocks.length; b++) {
            const tb = fb.blocks[b]?.terminator ?? null;
            const ta = fa.blocks[b]?.terminator ?? null;
            if (!sameCanonical(tb, ta)) {
              blockGraphK3 = -1;
              diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 altered block terminator without CFG witness for " + fb.name + ".", file));
              break;
            }
          }
        }
      }
    }
  }

  return { sigMatchK3, contractMatchK3, effectMatchK3, blockGraphK3 };
}

// --- Security-invariant preservation (scrub, fuel, thermal, ct_pq, budget) ---

function countSecurityGuards(gir) {
  let scrub = 0;
  let fuel = 0;
  let thermal = 0;
  let ct = 0;

  const inspectNodes = (nodes) => {
    if (!Array.isArray(nodes)) return;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!n || typeof n !== "object") continue;
      const fam = typeof n.family === "string" ? n.family.toLowerCase() : "";
      const op = typeof n.opcode === "string" ? n.opcode.toLowerCase() : "";
      if (op.includes("scrub") || op.includes("zeroize") || op.includes("region_free") || n.hasScrubOnAllExits === 1 || n.hasScrubOnAllExits === true) {
        scrub += 1;
      }
      if (op.includes("fuel")) {
        fuel += 1;
      }
      if (op.includes("thermal") || op.includes("temp")) {
        thermal += 1;
      }
      if (fam === "ct_pq" || op.includes("ct_") || op.includes("const_time")) {
        ct += 1;
      }
    }
  };

  const inspectGuardObj = (g) => {
    if (!g || typeof g !== "object") return;
    if (typeof g.scrub === "number" && Number.isInteger(g.scrub) && g.scrub >= 0) scrub += g.scrub;
    else if (g.scrub === true) scrub += 1;
    if (typeof g.fuel === "number" && Number.isInteger(g.fuel) && g.fuel >= 0) fuel += g.fuel;
    else if (g.fuel === true) fuel += 1;
    if (typeof g.thermal === "number" && Number.isInteger(g.thermal) && g.thermal >= 0) thermal += g.thermal;
    else if (g.thermal === true) thermal += 1;
    if (typeof g.constantTime === "number" && Number.isInteger(g.constantTime) && g.constantTime >= 0) ct += g.constantTime;
    else if (g.constantTime === true) ct += 1;
  };

  inspectNodes(gir.v2Nodes);
  inspectGuardObj(gir.securityGuards);
  if (gir.scrubOnExit === true) scrub += 1;

  if (Array.isArray(gir.flows)) {
    for (let i = 0; i < gir.flows.length; i++) {
      const f = gir.flows[i];
      if (!f || typeof f !== "object") continue;
      inspectNodes(f.v2Nodes);
      inspectGuardObj(f.securityGuards);
      if (f.scrubOnExit === true) scrub += 1;
    }
  }
  return { scrub, fuel, thermal, ct };
}

function checkSecurityInvariants(before, after, diagnostics, file) {
  const gb = countSecurityGuards(before);
  const ga = countSecurityGuards(after);

  let scrubPreservedK3 = 1;
  let fuelPreservedK3 = 1;
  let thermalPreservedK3 = 1;
  let ctPreservedK3 = 1;
  let budgetMonotoneK3 = 1;

  if (ga.scrub < gb.scrub || (before.scrubOnExit === true && after.scrubOnExit === false)) {
    scrubPreservedK3 = -1;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-002", "Post-opt GIR v2 removed or weakened memory scrub guard.", file));
  }
  if (ga.fuel < gb.fuel) {
    fuelPreservedK3 = -1;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-002", "Post-opt GIR v2 removed or weakened fuel check guard.", file));
  }
  if (ga.thermal < gb.thermal) {
    thermalPreservedK3 = -1;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-002", "Post-opt GIR v2 removed or weakened thermal check guard.", file));
  }
  if (ga.ct < gb.ct) {
    ctPreservedK3 = -1;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-002", "Post-opt GIR v2 removed or weakened constant-time/PQ guard.", file));
  }

  const eb = before.budgetEnvelope;
  const ea = after.budgetEnvelope;
  if (
    validateBudgetObject(eb) !== 1 ||
    validateBudgetObject(ea) !== 1 ||
    ea.fuel > eb.fuel ||
    ea.memBytes > eb.memBytes ||
    ea.tempResumeC > eb.tempResumeC ||
    ea.tempPauseC > eb.tempPauseC ||
    ea.tempHardStopC > eb.tempHardStopC ||
    ea.cpuCapPct > eb.cpuCapPct ||
    ea.telemetryMaxAgeMs > eb.telemetryMaxAgeMs
  ) {
    budgetMonotoneK3 = -1;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-002", "Post-opt GIR v2 loosened hardware/thermal/fuel budgetEnvelope.", file));
  }

  return { scrubPreservedK3, fuelPreservedK3, thermalPreservedK3, ctPreservedK3, budgetMonotoneK3 };
}

// --- Slice 91: Per-flow & CFG-level guard placement verifier (0 regexes, 0 Set/Map) ---

function countFlowSecurityGuards(flow) {
  let scrub = 0;
  let fuel = 0;
  let thermal = 0;
  let ct = 0;
  if (!flow || typeof flow !== "object") return { scrub, fuel, thermal, ct };
  if (Array.isArray(flow.v2Nodes)) {
    for (let i = 0; i < flow.v2Nodes.length; i++) {
      const n = flow.v2Nodes[i];
      if (!n || typeof n !== "object") continue;
      const fam = typeof n.family === "string" ? n.family.toLowerCase() : "";
      const op = typeof n.opcode === "string" ? n.opcode.toLowerCase() : "";
      const grd = typeof n.guard === "string" ? n.guard.toLowerCase() : "";
      if (op.includes("scrub") || op.includes("zeroize") || op.includes("region_free") || n.hasScrubOnAllExits === 1 || n.hasScrubOnAllExits === true) scrub += 1;
      if (op.includes("fuel") || grd === "fuel") fuel += 1;
      if (op.includes("thermal") || op.includes("temp") || grd === "thermal") thermal += 1;
      if (fam === "ct_pq" || op.includes("ct_") || op.includes("const_time")) ct += 1;
    }
  }
  const g = flow.securityGuards;
  if (g && typeof g === "object") {
    if (typeof g.scrub === "number" && Number.isInteger(g.scrub) && g.scrub >= 0) scrub += g.scrub;
    else if (g.scrub === true) scrub += 1;
    if (typeof g.fuel === "number" && Number.isInteger(g.fuel) && g.fuel >= 0) fuel += g.fuel;
    else if (g.fuel === true) fuel += 1;
    if (typeof g.thermal === "number" && Number.isInteger(g.thermal) && g.thermal >= 0) thermal += g.thermal;
    else if (g.thermal === true) thermal += 1;
    if (typeof g.constantTime === "number" && Number.isInteger(g.constantTime) && g.constantTime >= 0) ct += g.constantTime;
    else if (g.constantTime === true) ct += 1;
  }
  if (flow.scrubOnExit === true) scrub += 1;
  return { scrub, fuel, thermal, ct };
}

function classifyBlockOp(op) {
  let opName = "";
  let fam = "";
  let guard = "";
  let slot = "";
  let taint = "";
  if (typeof op === "string") {
    opName = op.toLowerCase();
  } else if (op && typeof op === "object") {
    if (typeof op.opcode === "string") opName = op.opcode.toLowerCase();
    else if (typeof op.op === "string") opName = op.op.toLowerCase();
    else if (typeof op.kind === "string") opName = op.kind.toLowerCase();
    if (typeof op.family === "string") fam = op.family.toLowerCase();
    if (typeof op.guard === "string") guard = op.guard.toLowerCase();
    if (typeof op.secretSlot === "string") slot = op.secretSlot;
    else if (typeof op.slot === "string") slot = op.slot;
    else if (typeof op.target === "string") slot = op.target;
    if (typeof op.taint === "string") taint = op.taint.toLowerCase();
  }
  const isScrub = opName.includes("scrub") || opName.includes("zeroize") || opName.includes("region_free");
  const isFuel = opName.includes("fuel") || guard === "fuel";
  const isThermal = opName.includes("thermal") || opName.includes("temp") || guard === "thermal";
  const isCt = fam === "ct_pq" || opName.includes("ct_") || opName.includes("const_time");
  const isSecretAlloc =
    !isScrub &&
    (opName.includes("secret_alloc") ||
      opName.includes("secret_buf") ||
      opName.includes("secretbuf") ||
      opName.includes("secret_copy") ||
      opName.includes("secret_load") ||
      taint === "secret");
  return { isScrub, isFuel, isThermal, isCt, isSecretAlloc, slot };
}

function getBlockSuccessors(block) {
  const term = block && typeof block === "object" ? block.terminator : null;
  if (!term || typeof term !== "object") return [];
  const kind = typeof term.kind === "string" ? term.kind.toLowerCase() : "";
  const out = [];
  const pushTarget = (t) => {
    if (t !== undefined && t !== null) out.push(String(t));
  };
  if (kind === "jump" || kind === "goto" || kind === "br") {
    pushTarget(term.target);
  } else if (kind === "branch" || kind === "cond_br" || kind === "if") {
    pushTarget(term.thenTarget !== undefined ? term.thenTarget : term.trueTarget);
    pushTarget(term.elseTarget !== undefined ? term.elseTarget : term.falseTarget);
  } else if (kind === "match" || kind === "switch") {
    if (Array.isArray(term.targets)) {
      for (let i = 0; i < term.targets.length; i++) pushTarget(term.targets[i]);
    }
    if (Array.isArray(term.arms)) {
      for (let i = 0; i < term.arms.length; i++) {
        if (term.arms[i] && typeof term.arms[i] === "object") pushTarget(term.arms[i].target);
      }
    }
    pushTarget(term.defaultTarget);
  }
  return out;
}

function isConditionalTerminator(term) {
  if (!term || typeof term !== "object" || typeof term.kind !== "string") return false;
  const k = term.kind.toLowerCase();
  return k === "branch" || k === "cond_br" || k === "if" || k === "match" || k === "switch";
}

function isExitTerminator(term, succs) {
  if (!term || typeof term !== "object") return succs.length === 0;
  const k = typeof term.kind === "string" ? term.kind.toLowerCase() : "";
  if (
    k === "return" ||
    k === "exit" ||
    k === "trap" ||
    k === "deny" ||
    k === "withhold" ||
    k === "abort" ||
    k === "budget_stop" ||
    k === "thermal_stop"
  ) {
    return true;
  }
  return succs.length === 0;
}

function analyzeFlowCfg(flow) {
  const blocks = Array.isArray(flow?.blocks) ? flow.blocks : [];
  const byId = Object.create(null);
  const order = [];
  const indexById = Object.create(null);
  const succsById = Object.create(null);
  const predsById = Object.create(null);
  const opsById = Object.create(null);
  const flagsById = Object.create(null);
  const exits = [];

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b || typeof b !== "object") continue;
    const id = String(b.id !== undefined ? b.id : i);
    byId[id] = b;
    indexById[id] = order.length;
    order.push(id);
    predsById[id] = [];
  }

  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    const b = byId[id];
    const rawSuccs = getBlockSuccessors(b);
    const validSuccs = [];
    for (let s = 0; s < rawSuccs.length; s++) {
      if (byId[rawSuccs[s]]) {
        validSuccs.push(rawSuccs[s]);
        predsById[rawSuccs[s]].push(id);
      }
    }
    succsById[id] = validSuccs;
    if (isExitTerminator(b.terminator, validSuccs)) exits.push(id);

    const ops = Array.isArray(b.ops) ? b.ops : [];
    const parsedOps = [];
    let hasScrub = false;
    let hasFuel = false;
    let hasThermal = false;
    let hasCt = false;
    let hasSecretAlloc = false;
    for (let j = 0; j < ops.length; j++) {
      const c = classifyBlockOp(ops[j]);
      parsedOps.push(c);
      if (c.isScrub) hasScrub = true;
      if (c.isFuel) hasFuel = true;
      if (c.isThermal) hasThermal = true;
      if (c.isCt) hasCt = true;
      if (c.isSecretAlloc) hasSecretAlloc = true;
    }
    opsById[id] = parsedOps;
    flagsById[id] = { hasScrub, hasFuel, hasThermal, hasCt, hasSecretAlloc };
  }

  const entryId = order.length > 0
    ? (flow.entryBlockId !== undefined && byId[String(flow.entryBlockId)] ? String(flow.entryBlockId) : order[0])
    : null;
  const reachable = Object.create(null);
  if (entryId !== null) {
    const queue = [entryId];
    reachable[entryId] = true;
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const succs = succsById[cur] || [];
      for (let i = 0; i < succs.length; i++) {
        const nxt = succs[i];
        if (!reachable[nxt]) {
          reachable[nxt] = true;
          queue.push(nxt);
        }
      }
    }
  }

  return { entryId, order, indexById, byId, succsById, predsById, opsById, flagsById, exits, reachable };
}

function checkMustGuardAllExitsAndLoops(cfg, guardKey) {
  if (cfg.order.length === 0 || cfg.entryId === null) return true;
  const entryId = cfg.entryId;
  const mustIn = Object.create(null);
  const mustOut = Object.create(null);

  for (let i = 0; i < cfg.order.length; i++) {
    const id = cfg.order[i];
    if (!cfg.reachable[id]) continue;
    mustIn[id] = id === entryId ? false : true;
    mustOut[id] = id === entryId ? Boolean(cfg.flagsById[id][guardKey]) : true;
  }

  let changed = true;
  let guardIter = 0;
  while (changed && guardIter < cfg.order.length * 4 + 8) {
    changed = false;
    guardIter += 1;
    for (let i = 0; i < cfg.order.length; i++) {
      const id = cfg.order[i];
      if (!cfg.reachable[id]) continue;
      let nextIn = false;
      if (id !== entryId) {
        const preds = cfg.predsById[id];
        let hasReachablePred = false;
        nextIn = true;
        for (let p = 0; p < preds.length; p++) {
          if (!cfg.reachable[preds[p]]) continue;
          hasReachablePred = true;
          if (!mustOut[preds[p]]) {
            nextIn = false;
            break;
          }
        }
        if (!hasReachablePred) nextIn = false;
      }
      const nextOut = nextIn || Boolean(cfg.flagsById[id][guardKey]);
      if (nextIn !== mustIn[id] || nextOut !== mustOut[id]) {
        mustIn[id] = nextIn;
        mustOut[id] = nextOut;
        changed = true;
      }
    }
  }

  for (let i = 0; i < cfg.exits.length; i++) {
    const eid = cfg.exits[i];
    if (cfg.reachable[eid] && !mustOut[eid]) return false;
  }

  // Secret erasure is required at every exit. Secrets may remain live during loops;
  // named-slot liveness separately checks that no live secret reaches an exit.
  // Fuel and thermal guards must still occur on every loop cycle.
  if (guardKey === "hasScrub") return true;

  // Fuel and thermal guards must dominate from the entry block (no unguarded entry work).
  if (!cfg.flagsById[entryId][guardKey]) return false;

  for (let i = 0; i < cfg.order.length; i++) {
    const u = cfg.order[i];
    if (!cfg.reachable[u]) continue;
    const succs = cfg.succsById[u];
    for (let s = 0; s < succs.length; s++) {
      const h = succs[s];
      if (!cfg.reachable[h]) continue;
      if (cfg.indexById[h] <= cfg.indexById[u]) {
        if (cfg.flagsById[h][guardKey]) continue;
        const seen = Object.create(null);
        const q = [];
        const hSuccs = cfg.succsById[h];
        for (let k = 0; k < hSuccs.length; k++) {
          const nxt = hSuccs[k];
          if (nxt === h) return false;
          if (cfg.reachable[nxt] && !cfg.flagsById[nxt][guardKey] && !seen[nxt]) {
            seen[nxt] = true;
            q.push(nxt);
          }
        }
        let qh = 0;
        while (qh < q.length) {
          const cur = q[qh++];
          const cs = cfg.succsById[cur];
          for (let k = 0; k < cs.length; k++) {
            const nxt = cs[k];
            if (nxt === h) return false;
            if (cfg.reachable[nxt] && !cfg.flagsById[nxt][guardKey] && !seen[nxt]) {
              seen[nxt] = true;
              q.push(nxt);
            }
          }
        }
      }
    }
  }

  return true;
}

function checkNamedSecretSlotsScrubbed(cfg) {
  const allSlots = Object.create(null);
  let hasNamed = false;
  for (let i = 0; i < cfg.order.length; i++) {
    const id = cfg.order[i];
    if (!cfg.reachable[id]) continue;
    const ops = cfg.opsById[id];
    for (let j = 0; j < ops.length; j++) {
      if (ops[j].isSecretAlloc && ops[j].slot.length > 0) {
        allSlots[ops[j].slot] = true;
        hasNamed = true;
      }
    }
  }
  if (!hasNamed) return true;

  const slotNames = Object.keys(allSlots);
  for (let s = 0; s < slotNames.length; s++) {
    const slot = slotNames[s];
    const liveIn = Object.create(null);
    const liveOut = Object.create(null);
    for (let i = 0; i < cfg.order.length; i++) {
      const id = cfg.order[i];
      liveIn[id] = false;
      liveOut[id] = false;
    }

    let changed = true;
    let iter = 0;
    while (changed && iter < cfg.order.length * 4 + 8) {
      changed = false;
      iter += 1;
      for (let i = 0; i < cfg.order.length; i++) {
        const id = cfg.order[i];
        if (!cfg.reachable[id]) continue;
        let nextIn = false;
        const preds = cfg.predsById[id];
        for (let p = 0; p < preds.length; p++) {
          if (cfg.reachable[preds[p]] && liveOut[preds[p]]) {
            nextIn = true;
            break;
          }
        }
        let live = nextIn;
        const ops = cfg.opsById[id];
        for (let j = 0; j < ops.length; j++) {
          const op = ops[j];
          if (op.isSecretAlloc && op.slot === slot) {
            live = true;
          } else if (op.isScrub && (op.slot === "" || op.slot === slot)) {
            live = false;
          }
        }
        if (nextIn !== liveIn[id] || live !== liveOut[id]) {
          liveIn[id] = nextIn;
          liveOut[id] = live;
          changed = true;
        }
      }
    }

    for (let i = 0; i < cfg.exits.length; i++) {
      const eid = cfg.exits[i];
      if (cfg.reachable[eid] && liveOut[eid]) return false;
    }
  }
  return true;
}

export function checkCfgGuardPlacement(before, after, diagnostics = [], file = "input.fungi") {
  let scrubAllExitsK3 = 1;
  let fuelDominatesK3 = 1;
  let thermalDominatesK3 = 1;
  let ctNoSecretBranchK3 = 1;
  let noDeadRelocationK3 = 1;

  const beforeFlows = Array.isArray(before?.flows) ? before.flows : [];
  const afterFlows = Array.isArray(after?.flows) ? after.flows : [];

  if (beforeFlows.length === afterFlows.length) {
    for (let i = 0; i < beforeFlows.length; i++) {
      const fb = beforeFlows[i];
      const fa = afterFlows[i];
      const gb = countFlowSecurityGuards(fb);
      const ga = countFlowSecurityGuards(fa);
      if (ga.scrub < gb.scrub || ga.fuel < gb.fuel || ga.thermal < gb.thermal || ga.ct < gb.ct) {
        const modB = countSecurityGuards(before);
        const modA = countSecurityGuards(after);
        if (modA.scrub >= modB.scrub && modA.fuel >= modB.fuel && modA.thermal >= modB.thermal && modA.ct >= modB.ct) {
          noDeadRelocationK3 = -1;
          diagnostics.push(
            makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 smuggled security guard out of flow " + String(fb?.name || i) + " into another flow.", file),
          );
        }
      }
    }
  }

  for (let i = 0; i < afterFlows.length; i++) {
    const fa = afterFlows[i];
    const fb = beforeFlows[i];
    const flowName = String(fa?.name || i);
    const cfgA = analyzeFlowCfg(fa);
    const cfgB = fb ? analyzeFlowCfg(fb) : null;

    let anyBlockScrubA = false;
    let anyBlockFuelA = false;
    let anyBlockThermalA = false;
    let anyBlockSecretA = fa?.hasSecrets === true;
    let anyDeadGuardA = false;
    let anyReachableScrubA = false;
    let anyReachableFuelA = false;
    let anyReachableThermalA = false;
    let anyReachableCtA = false;

    for (let b = 0; b < cfgA.order.length; b++) {
      const id = cfgA.order[b];
      const fl = cfgA.flagsById[id];
      const reach = Boolean(cfgA.reachable[id]);
      if (fl.hasScrub) {
        anyBlockScrubA = true;
        if (reach) anyReachableScrubA = true;
        else anyDeadGuardA = true;
      }
      if (fl.hasFuel) {
        anyBlockFuelA = true;
        if (reach) anyReachableFuelA = true;
        else anyDeadGuardA = true;
      }
      if (fl.hasThermal) {
        anyBlockThermalA = true;
        if (reach) anyReachableThermalA = true;
        else anyDeadGuardA = true;
      }
      if (fl.hasCt) {
        if (reach) anyReachableCtA = true;
        else anyDeadGuardA = true;
      }
      if (reach && fl.hasSecretAlloc) anyBlockSecretA = true;

      if (reach) {
        const term = cfgA.byId[id]?.terminator;
        if (isConditionalTerminator(term)) {
          if (term.secretCondition === true || term.secretBranch === true || term.condTaint === "secret" || term.condTaint === 1) {
            ctNoSecretBranchK3 = -1;
            diagnostics.push(
              makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 contains secret-dependent branch in reachable block " + id + " of flow " + flowName + ".", file),
            );
          } else if (term.condTaint === "unknown" || term.condTaint === 0) {
            if (ctNoSecretBranchK3 === 1) ctNoSecretBranchK3 = 0;
            diagnostics.push(
              makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 branch condition taint is UNKNOWN in block " + id + " of flow " + flowName + ".", file),
            );
          }
        }
      }
    }

    let anyBeforeReachableScrub = false;
    let anyBeforeReachableFuel = false;
    let anyBeforeReachableThermal = false;
    let anyBeforeReachableCt = false;
    if (cfgB) {
      for (let b = 0; b < cfgB.order.length; b++) {
        const id = cfgB.order[b];
        if (!cfgB.reachable[id]) continue;
        const fl = cfgB.flagsById[id];
        if (fl.hasScrub) anyBeforeReachableScrub = true;
        if (fl.hasFuel) anyBeforeReachableFuel = true;
        if (fl.hasThermal) anyBeforeReachableThermal = true;
        if (fl.hasCt) anyBeforeReachableCt = true;
      }
    }

    if (
      anyDeadGuardA &&
      ((!anyReachableScrubA && anyBeforeReachableScrub) ||
        (!anyReachableFuelA && anyBeforeReachableFuel) ||
        (!anyReachableThermalA && anyBeforeReachableThermal) ||
        (!anyReachableCtA && anyBeforeReachableCt) ||
        (!anyReachableScrubA && anyBlockScrubA) ||
        (!anyReachableFuelA && anyBlockFuelA) ||
        (!anyReachableThermalA && anyBlockThermalA))
    ) {
      noDeadRelocationK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 relocated security guard into an unreachable/dead block in flow " + flowName + ".", file),
      );
    }

    if (cfgA.order.length > 0 && (anyBlockSecretA || anyBlockScrubA || anyBeforeReachableScrub)) {
      const unnamedOk = checkMustGuardAllExitsAndLoops(cfgA, "hasScrub");
      const namedOk = checkNamedSecretSlotsScrubbed(cfgA);
      if (!unnamedOk || !namedOk) {
        scrubAllExitsK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 failed all-exit secret scrub post-dominance in flow " + flowName + ".", file),
        );
      }
    }

    if (cfgA.order.length > 0 && (anyBlockFuelA || anyBeforeReachableFuel || fa?.requireFuelDominance === true)) {
      if (!checkMustGuardAllExitsAndLoops(cfgA, "hasFuel")) {
        fuelDominatesK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 failed fuel guard dominance across reachable exits/loops in flow " + flowName + ".", file),
        );
      }
    }

    if (cfgA.order.length > 0 && (anyBlockThermalA || anyBeforeReachableThermal || fa?.requireThermalDominance === true)) {
      if (!checkMustGuardAllExitsAndLoops(cfgA, "hasThermal")) {
        thermalDominatesK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-005", "Post-opt GIR v2 failed thermal guard dominance across reachable exits/loops in flow " + flowName + ".", file),
        );
      }
    }
  }

  return { scrubAllExitsK3, fuelDominatesK3, thermalDominatesK3, ctNoSecretBranchK3, noDeadRelocationK3 };
}


// --- Slice 92: Full block-level CFG lowering completeness & legacy summary-only refusal ---

function isFlowSecuritySensitive(flow) {
  if (!flow || typeof flow !== "object") return false;
  if (flow.hasSecrets === true || flow.scrubOnExit === true) return true;
  if (flow.requireFuelDominance === true || flow.requireThermalDominance === true) return true;
  if (Array.isArray(flow.protected_values) && flow.protected_values.length > 0) return true;
  const g = countFlowSecurityGuards(flow);
  return g.scrub > 0 || g.fuel > 0 || g.thermal > 0 || g.ct > 0;
}

export function checkFullBlockLowering(before, after, diagnostics = [], file = "input.fungi") {
  let hasBlocksK3 = 1;
  let loweringCompleteK3 = 1;
  let guardsMaterializedK3 = 1;

  const beforeFlows = Array.isArray(before?.flows) ? before.flows : [];
  const afterFlows = Array.isArray(after?.flows) ? after.flows : [];

  const checkPresence = (flows, sideLabel, otherFlows) => {
    for (let i = 0; i < flows.length; i++) {
      const f = flows[i];
      const other = otherFlows[i];
      const flowName = String(f?.name || i);
      if (!Array.isArray(f?.blocks) || f.blocks.length === 0) {
        const sensitive =
          isFlowSecuritySensitive(f) ||
          Array.isArray(f?.blocks) ||
          (Array.isArray(other?.blocks) && other.blocks.length > 0);
        if (sensitive) {
          hasBlocksK3 = -1;
        } else if (hasBlocksK3 === 1) {
          hasBlocksK3 = 0;
        }
        diagnostics.push(
          makeDiagnostic(
            "FUNGI-OPT-007",
            "GIR v2 " + sideLabel + " refused legacy summary-only flow without CFG blocks: " + flowName + ".",
            file,
          ),
        );
      }
    }
  };

  checkPresence(beforeFlows, "pre-opt", afterFlows);
  checkPresence(afterFlows, "post-opt", beforeFlows);

  for (let i = 0; i < afterFlows.length; i++) {
    const fa = afterFlows[i];
    const flowName = String(fa?.name || i);

    if (fa?.cfgLowering !== undefined) {
      if (!isPlainRecord(fa.cfgLowering) || typeof fa.cfgLowering.complete !== "boolean") {
        loweringCompleteK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 has malformed cfgLowering metadata in flow " + flowName + ".", file),
        );
      } else if (fa.cfgLowering.complete === false) {
        if (loweringCompleteK3 === 1) loweringCompleteK3 = 0;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 CFG lowering incomplete (unsupported construct) in flow " + flowName + ".", file),
        );
      }
    }

    if (!Array.isArray(fa?.blocks) || fa.blocks.length === 0) continue;

    const cfgA = analyzeFlowCfg(fa);
    for (let b = 0; b < fa.blocks.length; b++) {
      const blk = fa.blocks[b];
      if (!blk || typeof blk !== "object" || !Array.isArray(blk.ops)) {
        loweringCompleteK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 contains malformed basic block in flow " + flowName + ".", file),
        );
        break;
      }
      if (!blk.terminator || typeof blk.terminator !== "object" || typeof blk.terminator.kind !== "string" || blk.terminator.kind.length === 0) {
        loweringCompleteK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 block missing valid terminator in flow " + flowName + ".", file),
        );
        break;
      }
      const rawSuccs = getBlockSuccessors(blk);
      for (let s = 0; s < rawSuccs.length; s++) {
        if (!cfgA.byId[rawSuccs[s]]) {
          loweringCompleteK3 = -1;
          diagnostics.push(
            makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 block has dangling successor target " + rawSuccs[s] + " in flow " + flowName + ".", file),
          );
          break;
        }
      }
    }

    let reachableScrubCount = 0;
    let reachableFuelCount = 0;
    let reachableThermalCount = 0;
    let reachableCtCount = 0;
    const materializedSecretSlots = Object.create(null);

    for (let b = 0; b < cfgA.order.length; b++) {
      const id = cfgA.order[b];
      if (!cfgA.reachable[id]) continue;
      const ops = cfgA.opsById[id];
      for (let j = 0; j < ops.length; j++) {
        if (ops[j].isScrub) reachableScrubCount += 1;
        if (ops[j].isFuel) reachableFuelCount += 1;
        if (ops[j].isThermal) reachableThermalCount += 1;
        if (ops[j].isCt) reachableCtCount += 1;
        if (ops[j].isSecretAlloc && ops[j].slot.length > 0) {
          materializedSecretSlots[ops[j].slot] = true;
        }
      }
    }
    const anyReachableScrub = reachableScrubCount > 0;
    const anyReachableFuel = reachableFuelCount > 0;
    const anyReachableThermal = reachableThermalCount > 0;
    const anyReachableCt = reachableCtCount > 0;

    const ga = countFlowSecurityGuards(fa);
    if ((ga.fuel > 0 || fa.requireFuelDominance === true) && !anyReachableFuel) {
      guardsMaterializedK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 declared fuel guard without reachable block-level gir.fuel_check in flow " + flowName + ".", file),
      );
    }
    if ((ga.thermal > 0 || fa.requireThermalDominance === true) && !anyReachableThermal) {
      guardsMaterializedK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 declared thermal guard without reachable block-level gir.thermal_check in flow " + flowName + ".", file),
      );
    }
    const hasProtected = Array.isArray(fa.protected_values) && fa.protected_values.length > 0;
    if ((ga.scrub > 0 || fa.hasSecrets === true || hasProtected) && !anyReachableScrub) {
      guardsMaterializedK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 declared secrets/scrub guard without reachable block-level gir.scrub in flow " + flowName + ".", file),
      );
    }
    if (ga.ct > 0 && !anyReachableCt) {
      guardsMaterializedK3 = -1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 declared constant-time guard without reachable block-level ct_pq op in flow " + flowName + ".", file),
      );
    }
    const sg = fa.securityGuards;
    if (sg && typeof sg === "object") {
      if (typeof sg.fuel === "number" && Number.isInteger(sg.fuel) && sg.fuel > reachableFuelCount) {
        guardsMaterializedK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 securityGuards.fuel exceeds reachable block-level gir.fuel_check ops in flow " + flowName + ".", file),
        );
      }
      if (typeof sg.thermal === "number" && Number.isInteger(sg.thermal) && sg.thermal > reachableThermalCount) {
        guardsMaterializedK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 securityGuards.thermal exceeds reachable block-level gir.thermal_check ops in flow " + flowName + ".", file),
        );
      }
      if (typeof sg.scrub === "number" && Number.isInteger(sg.scrub) && sg.scrub > reachableScrubCount) {
        guardsMaterializedK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 securityGuards.scrub exceeds reachable block-level gir.scrub ops in flow " + flowName + ".", file),
        );
      }
      if (typeof sg.constantTime === "number" && Number.isInteger(sg.constantTime) && sg.constantTime > reachableCtCount) {
        guardsMaterializedK3 = -1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 securityGuards.constantTime exceeds reachable block-level ct_pq ops in flow " + flowName + ".", file),
        );
      }
    }
    if (hasProtected) {
      for (let p = 0; p < fa.protected_values.length; p++) {
        const pv = fa.protected_values[p];
        const pvName = typeof pv === "string" ? pv : (pv && typeof pv.name === "string" ? pv.name : "");
        if (pvName.length > 0 && !materializedSecretSlots[pvName]) {
          guardsMaterializedK3 = -1;
          diagnostics.push(
            makeDiagnostic("FUNGI-OPT-007", "Post-opt GIR v2 protected value " + pvName + " not materialized as a secret slot in flow " + flowName + ".", file),
          );
        }
      }
    }
  }

  return { hasBlocksK3, loweringCompleteK3, guardsMaterializedK3 };
}

// --- Slice 91: Program- and operation-bound Interval Certificate v2 verifier ---

const BOUND_CERT_V2_KEYS = Object.freeze([
  "schema",
  "programDigest",
  "flowName",
  "opId",
  "bitWidth",
  "signed",
  "obligation",
  "lo",
  "hi",
  "boundLo",
  "boundHi",
  "claimed",
  "digest",
]);

function toBigIntStrictLocal(v) {
  if (typeof v === "bigint") return v;
  if (typeof v === "number" && Number.isSafeInteger(v)) return BigInt(v);
  if (typeof v === "string" && v.length > 0 && v.length <= 32) {
    let idx = 0;
    if (v.charCodeAt(0) === 45) idx = 1;
    if (idx === v.length) return undefined;
    for (let i = idx; i < v.length; i++) {
      const c = v.charCodeAt(i);
      if (c < 48 || c > 57) return undefined;
    }
    try {
      return BigInt(v);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function getWidthRangeBigInt(bitWidth, signed) {
  if (bitWidth === 32 && signed === true) return { min: -2147483648n, max: 2147483647n };
  if (bitWidth === 32 && signed === false) return { min: 0n, max: 4294967295n };
  if (bitWidth === 64 && signed === true) return { min: -9223372036854775808n, max: 9223372036854775807n };
  if (bitWidth === 64 && signed === false) return { min: 0n, max: 18446744073709551615n };
  return null;
}

function hasExactBoundCertKeys(obj) {
  if (!isPlainRecord(obj)) return false;
  const ownKeys = Object.keys(obj);
  if (ownKeys.length !== BOUND_CERT_V2_KEYS.length) return false;
  const seen = Object.create(null);
  for (let i = 0; i < ownKeys.length; i++) seen[ownKeys[i]] = true;
  for (let i = 0; i < BOUND_CERT_V2_KEYS.length; i++) {
    if (!seen[BOUND_CERT_V2_KEYS[i]]) return false;
  }
  return true;
}

export function computeBoundIntervalCertificateV2Digest(cert) {
  const fields = [
    String(cert?.schema ?? ""),
    String(cert?.programDigest ?? ""),
    String(cert?.flowName ?? ""),
    String(cert?.opId ?? ""),
    String(cert?.bitWidth ?? ""),
    String(cert?.signed ?? ""),
    String(cert?.obligation ?? ""),
    String(cert?.lo ?? ""),
    String(cert?.hi ?? ""),
    String(cert?.boundLo ?? ""),
    String(cert?.boundHi ?? ""),
    String(cert?.claimed ?? ""),
  ];
  const h = crypto.createHash("sha256");
  h.update("galerina.k3.interval-certificate.v2.bound\0", "utf8");
  for (let i = 0; i < fields.length; i++) {
    const buf = Buffer.from(fields[i], "utf8");
    h.update(String(buf.length) + ":", "utf8");
    h.update(buf);
    h.update("\0", "utf8");
  }
  return "sha256:" + h.digest("hex");
}

export function verifyBoundIntervalCertificateV2(cert, expectedContext = {}, options = {}) {
  const policy = loadPostOptGirValidatorPolicy();
  const unprovedFlagK3 = options?.unprovedFlag === undefined ? -1 : options.unprovedFlag;

  if (cert === undefined || cert === null) {
    const verdict = policy.pogvIntervalCertBindingK3(0, 0, 0, 0, 0, unprovedFlagK3);
    return Object.freeze({
      verdict,
      ok: false,
      retainRuntimeCheck: true,
      schemaValid: false,
      programBound: false,
      opBound: false,
      widthValid: false,
      boundsValid: false,
    });
  }

  if (!hasExactBoundCertKeys(cert)) {
    const verdict = policy.pogvIntervalCertBindingK3(-1, -1, -1, -1, -1, unprovedFlagK3);
    return Object.freeze({
      verdict,
      ok: false,
      retainRuntimeCheck: true,
      schemaValid: false,
      programBound: false,
      opBound: false,
      widthValid: false,
      boundsValid: false,
    });
  }

  const expectedDigest = computeBoundIntervalCertificateV2Digest(cert);
  const schemaOk = cert.schema === INTERVAL_CERTIFICATE_V2_BOUND_SCHEMA;
  const obligationOk = typeof cert.obligation === "string" && cert.obligation.length > 0;
  const digestOk = typeof cert.digest === "string" && cert.digest === expectedDigest;
  const claimedOk = cert.claimed === 1;
  const schemaValid = schemaOk && obligationOk && digestOk && claimedOk;
  const schemaValidK3 = schemaValid ? 1 : -1;

  const expectedProgramDigest = expectedContext?.programDigest;
  let programDigestMatchK3 = -1;
  if (!isValidSha256Prefixed(expectedProgramDigest)) {
    programDigestMatchK3 = 0;
  } else if (cert.programDigest === expectedProgramDigest) {
    programDigestMatchK3 = 1;
  } else {
    programDigestMatchK3 = options?.treatStaleProgramAsUnknown === true ? 0 : -1;
  }

  const flowOk =
    typeof cert.flowName === "string" &&
    cert.flowName.length > 0 &&
    (expectedContext?.flowName === undefined || cert.flowName === expectedContext.flowName);
  const opOk =
    typeof cert.opId === "string" &&
    cert.opId.length > 0 &&
    (expectedContext?.opId === undefined || cert.opId === expectedContext.opId);
  const opBindingMatchK3 = flowOk && opOk ? 1 : -1;

  const range = getWidthRangeBigInt(cert.bitWidth, cert.signed);
  const expectedWidthOk = expectedContext?.bitWidth === undefined || cert.bitWidth === expectedContext.bitWidth;
  const expectedSignedOk = expectedContext?.signed === undefined || cert.signed === expectedContext.signed;
  const widthValid = range !== null && expectedWidthOk && expectedSignedOk;
  const widthMatchK3 = widthValid ? 1 : -1;

  const lo = toBigIntStrictLocal(cert.lo);
  const hi = toBigIntStrictLocal(cert.hi);
  const boundLo = toBigIntStrictLocal(cert.boundLo);
  const boundHi = toBigIntStrictLocal(cert.boundHi);

  let boundsRecheckK3 = 0;
  if (options?.skipRecheck !== true) {
    if (range !== null && lo !== undefined && hi !== undefined && boundLo !== undefined && boundHi !== undefined) {
      const holds = lo <= hi && lo >= boundLo && hi <= boundHi && lo >= range.min && hi <= range.max;
      boundsRecheckK3 = holds ? 1 : -1;
    } else {
      boundsRecheckK3 = -1;
    }
  }

  const verdict = policy.pogvIntervalCertBindingK3(
    schemaValidK3,
    programDigestMatchK3,
    opBindingMatchK3,
    widthMatchK3,
    boundsRecheckK3,
    unprovedFlagK3,
  );

  return Object.freeze({
    verdict,
    ok: verdict === 1,
    retainRuntimeCheck: verdict !== 1,
    schemaValid,
    programBound: programDigestMatchK3 === 1,
    opBound: opBindingMatchK3 === 1,
    widthValid,
    boundsValid: boundsRecheckK3 === 1,
    expectedDigest,
  });
}

function checkAttachedIntervalCertificates(policy, afterGirV2, afterHash, diagnostics, file) {
  let intervalCertK3 = 1;
  const checkList = (certs, flowName) => {
    if (certs === undefined) return;
    if (!Array.isArray(certs)) {
      intervalCertK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-006", "Post-opt GIR v2 intervalCertificates field must be an array.", file));
      return;
    }
    for (let i = 0; i < certs.length; i++) {
      const cert = certs[i];
      const ctx = { programDigest: afterHash };
      if (flowName !== undefined) ctx.flowName = flowName;
      const res = verifyBoundIntervalCertificateV2(cert, ctx);
      intervalCertK3 = policy.pogvAndK3(intervalCertK3, res.verdict);
      if (res.verdict !== 1) {
        diagnostics.push(
          makeDiagnostic(
            "FUNGI-OPT-006",
            "Post-opt GIR v2 bound interval certificate failed verification (verdict " + String(res.verdict) + ") for " + String(flowName || "module") + "[" + i + "].",
            file,
          ),
        );
      }
    }
  };

  checkList(afterGirV2?.intervalCertificates, undefined);
  if (Array.isArray(afterGirV2?.flows)) {
    for (let i = 0; i < afterGirV2.flows.length; i++) {
      const f = afterGirV2.flows[i];
      checkList(f?.intervalCertificates, f?.name);
    }
  }
  return intervalCertK3;
}

// --- Witness soundness & ownership monotonicity ---

function checkOwnershipMonotonicity(before, after, diagnostics, file) {
  for (let i = 0; i < before.flows.length; i++) {
    const ob = before.flows[i]?.ownership;
    const oa = after.flows[i]?.ownership;
    if (ob === undefined && oa === undefined) continue;
    if (!isPlainRecord(ob) || !isPlainRecord(oa)) {
      diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Post-opt GIR v2 corrupted flow ownership map for " + before.flows[i].name + ".", file));
      return -1;
    }
    const keys = Object.keys(ob);
    for (let k = 0; k < keys.length; k++) {
      const slot = keys[k];
      const sb = ob[slot];
      const sa = oa[slot];
      if (!VALID_OWNERSHIP_STATES[sb] || !VALID_OWNERSHIP_STATES[sa]) {
        diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Post-opt GIR v2 has invalid ownership state on slot " + slot + ".", file));
        return -1;
      }
      if (sb === sa) continue;
      if (sb === "maybe" && (sa === "init" || sa === "uninit")) continue;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-003", "Post-opt GIR v2 violated monotonic ownership narrowing (" + sb + " -> " + sa + ") on slot " + slot + ".", file),
      );
      return -1;
    }
  }
  return 1;
}

function checkWitnessSoundness(policy, before, after, beforeHash, afterHash, witnesses, diagnostics, file) {
  const ownershipMonotoneK3 = checkOwnershipMonotonicity(before, after, diagnostics, file);
  if (witnesses === undefined) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Post-opt GIR v2 rewrite witnesses are missing (K3 UNKNOWN).", file));
    return {
      witnessCount: 0,
      kindValidK3: 0,
      disjointTargetsK3: 0,
      singlePassHomogeneousK3: 0,
      residualUnwitnessedDiffs: beforeHash === afterHash ? 0 : 1,
      ownershipMonotoneK3,
    };
  }
  if (!Array.isArray(witnesses)) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Post-opt GIR v2 rewrite witnesses must be an array.", file));
    return {
      witnessCount: -1,
      kindValidK3: -1,
      disjointTargetsK3: -1,
      singlePassHomogeneousK3: -1,
      residualUnwitnessedDiffs: 1,
      ownershipMonotoneK3,
    };
  }

  if (witnesses.length === 0) {
    const diffs = beforeHash === afterHash ? 0 : 1;
    if (diffs > 0) {
      diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Post-opt GIR v2 mutated IR with zero rewrite witnesses.", file));
    }
    return {
      witnessCount: 0,
      kindValidK3: diffs === 0 ? 1 : -1,
      disjointTargetsK3: 1,
      singlePassHomogeneousK3: 1,
      residualUnwitnessedDiffs: diffs,
      ownershipMonotoneK3,
    };
  }

  let kindValidK3 = 1;
  let singlePassHomogeneousK3 = 1;
  let disjointTargetsK3 = 1;
  let firstKindCode = null;
  const seenTargets = Object.create(null);
  const witnessedFlows = Object.create(null);
  let hasProgramScopeWitness = false;

  for (let i = 0; i < witnesses.length; i++) {
    const w = witnesses[i];
    if (!isPlainRecord(w)) {
      kindValidK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Rewrite witness at index " + i + " is not a plain record.", file));
      continue;
    }
    const kindCode =
      typeof w.kind === "string" && Object.prototype.hasOwnProperty.call(WITNESS_KIND_BY_NAME, w.kind)
        ? WITNESS_KIND_BY_NAME[w.kind]
        : w.kind === undefined
          ? 0
          : -1;
    const kv = policy.pogvWitnessKindK3(kindCode);
    if (kv !== 1) {
      kindValidK3 = policy.pogvAndK3(kindValidK3, kv);
      diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Unsupported or missing rewrite witness kind: " + String(w.kind) + ".", file));
      continue;
    }
    if (firstKindCode === null) {
      firstKindCode = kindCode;
    } else if (kindCode !== firstKindCode) {
      singlePassHomogeneousK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Mixed rewrite witness kinds in a single optimization pass are refused.", file));
    }

    if (kindCode !== POST_OPT_WITNESS_KIND.IDENTITY) {
      if (typeof w.flow !== "string" || w.flow.length === 0) {
        if (w.scope === "program" && typeof w.site === "string" && w.site.length > 0) {
          hasProgramScopeWitness = true;
          const tk = "program::" + w.site;
          if (seenTargets[tk]) {
            disjointTargetsK3 = -1;
            diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Overlapping program-scope rewrite witness target: " + tk + ".", file));
          }
          seenTargets[tk] = true;
        } else {
          kindValidK3 = -1;
          diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Non-identity rewrite witness must name target flow and site.", file));
        }
      } else {
        const site = w.site ?? w.slot ?? w.inst ?? w.block;
        if (site === undefined || site === null || String(site).length === 0) {
          kindValidK3 = -1;
          diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Non-identity rewrite witness for flow " + w.flow + " is missing target site/slot/inst/block.", file));
        } else {
          const tk = w.flow + "::" + String(w.block ?? "*") + "::" + String(site);
          if (seenTargets[tk]) {
            disjointTargetsK3 = -1;
            diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Overlapping rewrite witness target: " + tk + ".", file));
          }
          seenTargets[tk] = true;
          witnessedFlows[w.flow] = true;
        }
      }
    }
  }

  // Residual unwitnessed diffs check.
  let residualUnwitnessedDiffs = 0;
  if (firstKindCode === POST_OPT_WITNESS_KIND.IDENTITY) {
    if (beforeHash !== afterHash) {
      residualUnwitnessedDiffs += 1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-003", "Identity witness supplied but before/after GIR v2 digests differ.", file));
    }
  } else {
    for (let i = 0; i < before.flows.length; i++) {
      const fb = before.flows[i];
      const fa = after.flows[i];
      if (!sameCanonical(fb, fa) && !witnessedFlows[fb.name]) {
        residualUnwitnessedDiffs += 1;
        diagnostics.push(
          makeDiagnostic("FUNGI-OPT-003", "Unwitnessed post-opt GIR v2 mutation in flow " + fb.name + ".", file),
        );
      }
    }
    const progBefore = {
      v2Nodes: before.v2Nodes ?? [],
      regions: before.regions ?? [],
      linkTable: before.linkTable ?? [],
      budgetEnvelope: before.budgetEnvelope ?? null,
    };
    const progAfter = {
      v2Nodes: after.v2Nodes ?? [],
      regions: after.regions ?? [],
      linkTable: after.linkTable ?? [],
      budgetEnvelope: after.budgetEnvelope ?? null,
    };
    if (!sameCanonical(progBefore, progAfter) && !hasProgramScopeWitness) {
      // Allow budget tightening only when no other program table changed? No: any program-level mutation needs a witness!
      residualUnwitnessedDiffs += 1;
      diagnostics.push(
        makeDiagnostic("FUNGI-OPT-003", "Unwitnessed program-level GIR v2 mutation (v2Nodes/regions/linkTable/budgetEnvelope).", file),
      );
    }
  }

  return {
    witnessCount: witnesses.length,
    kindValidK3,
    disjointTargetsK3,
    singlePassHomogeneousK3,
    residualUnwitnessedDiffs,
    ownershipMonotoneK3,
  };
}

// --- Unforgeable VerifiedUnit HMAC signing & verification ---

function computeUnitHmac(fields) {
  const canonical = JSON.stringify({
    schema: fields.schema,
    beforeHash: fields.beforeHash,
    afterHash: fields.afterHash,
    witnessDigest: fields.witnessDigest,
    backendTarget: fields.backendTarget,
    postOptVerdict: fields.postOptVerdict,
  });
  return crypto.createHmac("sha256", PROCESS_UNIT_HMAC_KEY).update(canonical, "utf8").digest("hex");
}

function resolveBackendTargetCode(target) {
  if (typeof target === "number" && Number.isInteger(target)) return target;
  if (target === undefined || target === null || target === "") return 0;
  if (typeof target === "string" && Object.prototype.hasOwnProperty.call(BACKEND_BY_NAME, target)) {
    return BACKEND_BY_NAME[target];
  }
  return -1;
}

// --- Public API ---

export function validatePostOptGirV2Rewrite(beforeGirV2, afterGirV2, witnesses, options = {}) {
  const policy = loadPostOptGirValidatorPolicy();
  const file = typeof options?.file === "string" && options.file.length > 0 ? options.file : "input.fungi";
  const backendTarget = options?.backendTarget ?? "wasm-standalone";
  const backendCode = resolveBackendTargetCode(backendTarget);
  const diagnostics = [];

  let beforeValidK3 = validateGirV2BasicK3(beforeGirV2);
  let afterValidK3 = validateGirV2BasicK3(afterGirV2);
  let reverifyAfterK3 = afterValidK3;

  if (typeof options?.reverifyGirV2 === "function") {
    try {
      const rb = options.reverifyGirV2(beforeGirV2);
      const ra = options.reverifyGirV2(afterGirV2);
      beforeValidK3 = policy.pogvAndK3(beforeValidK3, isK3(rb) ? rb : -1);
      afterValidK3 = policy.pogvAndK3(afterValidK3, isK3(ra) ? ra : -1);
      reverifyAfterK3 = policy.pogvAndK3(reverifyAfterK3, isK3(ra) ? ra : -1);
    } catch {
      beforeValidK3 = -1;
      afterValidK3 = -1;
      reverifyAfterK3 = -1;
    }
  }

  if (beforeValidK3 !== 1) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Pre-optimization GIR v2 failed structural invariant verification.", file));
  }
  if (afterValidK3 !== 1) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-001", "Post-optimization GIR v2 failed independent reverification.", file));
  }

  const beforeHash = beforeValidK3 === 1 ? computeCanonicalGirV2Digest(beforeGirV2) : "";
  const afterHash = afterValidK3 === 1 ? computeCanonicalGirV2Digest(afterGirV2) : "";
  const witnessDigest = Array.isArray(witnesses) ? canonicalDigest(witnesses) : "";

  let structuralK3 = -1;
  let securityK3 = -1;
  let witnessK3 = -1;
  let fullBlockLoweringK3 = -1;

  if (beforeValidK3 === 1 && afterValidK3 === 1) {
    const st = checkStructuralPreservation(beforeGirV2, afterGirV2, witnesses, diagnostics, file);
    structuralK3 = policy.pogvStructuralPreservationK3(
      beforeValidK3,
      afterValidK3,
      st.sigMatchK3,
      st.contractMatchK3,
      st.effectMatchK3,
      st.blockGraphK3,
    );

    const sec = checkSecurityInvariants(beforeGirV2, afterGirV2, diagnostics, file);
    const cfgP = checkCfgGuardPlacement(beforeGirV2, afterGirV2, diagnostics, file);
    const cfgPlacementK3 = policy.pogvCfgGuardPlacementK3(
      cfgP.scrubAllExitsK3,
      cfgP.fuelDominatesK3,
      cfgP.thermalDominatesK3,
      cfgP.ctNoSecretBranchK3,
      cfgP.noDeadRelocationK3,
    );
    const fullBlk = checkFullBlockLowering(beforeGirV2, afterGirV2, diagnostics, file);
    fullBlockLoweringK3 = policy.pogvFullBlockLoweringGateK3(
      fullBlk.hasBlocksK3,
      fullBlk.loweringCompleteK3,
      fullBlk.guardsMaterializedK3,
    );
    const cfgPlacementCombinedK3 = policy.pogvAndK3(cfgPlacementK3, fullBlockLoweringK3);
    const intervalCertK3 = checkAttachedIntervalCertificates(policy, afterGirV2, afterHash, diagnostics, file);
    securityK3 = policy.pogvSecurityInvariantV2K3(
      sec.scrubPreservedK3,
      sec.fuelPreservedK3,
      sec.thermalPreservedK3,
      sec.ctPreservedK3,
      sec.budgetMonotoneK3,
      cfgPlacementCombinedK3,
      intervalCertK3,
    );

    const wit = checkWitnessSoundness(policy, beforeGirV2, afterGirV2, beforeHash, afterHash, witnesses, diagnostics, file);
    witnessK3 = policy.pogvWitnessSoundnessK3(
      wit.witnessCount,
      wit.kindValidK3,
      wit.disjointTargetsK3,
      wit.singlePassHomogeneousK3,
      wit.residualUnwitnessedDiffs,
      wit.ownershipMonotoneK3,
    );
  } else {
    structuralK3 = policy.pogvStructuralPreservationK3(beforeValidK3, afterValidK3, 0, 0, 0, 0);
    securityK3 = beforeValidK3 === -1 || afterValidK3 === -1 ? -1 : 0;
    witnessK3 = beforeValidK3 === -1 || afterValidK3 === -1 ? -1 : 0;
  }

  const pairVerdict = policy.pogvPostOptPairGateK3(structuralK3, securityK3, witnessK3, reverifyAfterK3);
  const mintVerdict = policy.pogvVerifiedUnitMintK3(
    pairVerdict,
    isValidSha256Prefixed(beforeHash) ? 1 : (beforeValidK3 === 0 ? 0 : -1),
    isValidSha256Prefixed(afterHash) ? 1 : (afterValidK3 === 0 ? 0 : -1),
    isValidSha256Prefixed(witnessDigest) ? 1 : (witnesses === undefined ? 0 : -1),
    backendCode,
  );
  if (backendCode < 0) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Unsupported backend target for VerifiedUnit: " + String(backendTarget) + ".", file));
  }

  const finalVerdict = policy.pogvAndK3(pairVerdict, mintVerdict);
  const exit = policy.pogvExitK3(finalVerdict);
  let verifiedUnit = null;

  if (exit === 1) {
    const baseFields = {
      schema: VERIFIED_UNIT_SCHEMA,
      beforeHash,
      afterHash,
      witnessDigest,
      backendTarget: String(backendTarget),
      postOptVerdict: 1,
    };
    const hmac = computeUnitHmac(baseFields);
    verifiedUnit = Object.freeze({
      ...baseFields,
      hmac,
    });
  }

  return Object.freeze({
    ok: exit === 1,
    verdict: finalVerdict,
    exit,
    beforeHash,
    afterHash,
    witnessDigest,
    structuralK3,
    securityK3,
    fullBlockLoweringK3,
    witnessK3,
    reverifyAfterK3,
    diagnostics: Object.freeze(diagnostics),
    verifiedUnit,
  });
}

export function verifyBackendGirV2Unit(unit, options = {}) {
  const policy = loadPostOptGirValidatorPolicy();
  const file = typeof options?.file === "string" && options.file.length > 0 ? options.file : "input.fungi";
  const expectedAfterHash = options?.expectedAfterHash;
  const expectedBackendTarget = options?.expectedBackendTarget;
  const diagnostics = [];

  if (unit === undefined || unit === null) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission withheld: VerifiedUnit token is missing.", file));
    const verdict = policy.pogvBackendAdmissionGateK3(0, 0, 0, 0, 0);
    return Object.freeze({
      ok: false,
      verdict,
      exit: policy.pogvExitK3(verdict),
      diagnostics: Object.freeze(diagnostics),
    });
  }

  if (!isPlainRecord(unit) || unit.schema !== VERIFIED_UNIT_SCHEMA || typeof unit.hmac !== "string" || unit.hmac.length !== 64) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission refused: malformed or forged VerifiedUnit token.", file));
    const verdict = policy.pogvBackendAdmissionGateK3(1, -1, -1, -1, -1);
    return Object.freeze({
      ok: false,
      verdict,
      exit: policy.pogvExitK3(verdict),
      diagnostics: Object.freeze(diagnostics),
    });
  }

  let tokenAuthenticK3 = -1;
  try {
    const expectedHmac = computeUnitHmac({
      schema: unit.schema,
      beforeHash: unit.beforeHash,
      afterHash: unit.afterHash,
      witnessDigest: unit.witnessDigest,
      backendTarget: unit.backendTarget,
      postOptVerdict: unit.postOptVerdict,
    });
    const actualBuf = Buffer.from(unit.hmac, "hex");
    const expectedBuf = Buffer.from(expectedHmac, "hex");
    if (actualBuf.length === 32 && expectedBuf.length === 32 && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      tokenAuthenticK3 = 1;
    }
  } catch {
    tokenAuthenticK3 = -1;
  }
  if (tokenAuthenticK3 !== 1) {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission refused: VerifiedUnit HMAC signature invalid (forged or tampered).", file));
  }

  let afterHashMatchK3 = 0;
  if (expectedAfterHash !== undefined && expectedAfterHash !== "") {
    if (isValidSha256Prefixed(expectedAfterHash) && unit.afterHash === expectedAfterHash) {
      afterHashMatchK3 = 1;
    } else {
      afterHashMatchK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission refused: VerifiedUnit afterHash does not match emitted GIR v2.", file));
    }
  } else {
    afterHashMatchK3 = 0;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission withheld: expectedAfterHash not provided.", file));
  }

  let targetMatchK3 = 0;
  if (expectedBackendTarget !== undefined && expectedBackendTarget !== "") {
    const expectedCode = resolveBackendTargetCode(expectedBackendTarget);
    if (expectedCode >= 1 && unit.backendTarget === expectedBackendTarget) {
      targetMatchK3 = 1;
    } else {
      targetMatchK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission refused: VerifiedUnit backendTarget mismatch.", file));
    }
  } else {
    targetMatchK3 = 0;
    diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission withheld: expectedBackendTarget not provided.", file));
  }

  const postOptVerdictK3 = isK3(unit.postOptVerdict) ? unit.postOptVerdict : -1;
  const verdict = policy.pogvBackendAdmissionGateK3(1, tokenAuthenticK3, afterHashMatchK3, targetMatchK3, postOptVerdictK3);
  const exit = policy.pogvExitK3(verdict);

  return Object.freeze({
    ok: exit === 1,
    verdict,
    exit,
    diagnostics: Object.freeze(diagnostics),
  });
}

export function checkPostOptGirV2(pair, file = "input.fungi", options = {}) {
  if (!pair || typeof pair !== "object" || Array.isArray(pair) || isProxy(pair)) {
    const diag = makeDiagnostic("FUNGI-OPT-001", "Post-opt GIR v2 rewrite descriptor is missing or invalid.", file);
    return Object.freeze({
      ok: false,
      verdict: -1,
      exit: -1,
      diagnostics: Object.freeze([diag]),
      verifiedUnit: null,
      result: null,
    });
  }
  const result = validatePostOptGirV2Rewrite(pair.before, pair.after, pair.witnesses, {
    ...options,
    file,
    backendTarget: pair.backendTarget ?? options?.backendTarget ?? "wasm-standalone",
  });
  return Object.freeze({
    ok: result.ok,
    verdict: result.verdict,
    exit: result.exit,
    diagnostics: result.diagnostics,
    verifiedUnit: result.verifiedUnit,
    result,
  });
}

// --- Slice 87: mandatory backend admission bound to the exact program ---

const CACHED_BACKEND_AUTH_FIELDS = Object.freeze([
  "authorized",
  "authDecision",
  "cachedAuth",
  "cachedAuthorization",
  "cachedAuthorisation",
  "cachedVerifiedUnit",
  "allowToken",
  "verdictToken",
  "permissionToken",
  "skipVerification",
  "skipPostOptVerification",
]);

export function checkFreshBackendAuthorizationK3(...records) {
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (record === undefined || record === null) continue;
    if (typeof record !== "object" || isProxy(record)) return -1;
    for (let j = 0; j < CACHED_BACKEND_AUTH_FIELDS.length; j++) {
      if (Object.prototype.hasOwnProperty.call(record, CACHED_BACKEND_AUTH_FIELDS[j])) return -1;
    }
  }
  return 1;
}

function compareBoundDigests(actual, expected) {
  if (actual === undefined || actual === null || actual === "" || expected === undefined || expected === null || expected === "") return 0;
  if (!isValidSha256Prefixed(actual) || !isValidSha256Prefixed(expected)) return -1;
  return actual === expected ? 1 : -1;
}

function normalizeDeclaredDigest(value) {
  if (typeof value !== "string") return "invalid";
  const hex = value.startsWith("sha256:") ? value.slice(7) : value;
  return "sha256:" + hex.toLowerCase();
}

export function admitBoundBackendGirV2(input = {}) {
  const diagnostics = [];
  let file = "input.fungi";
  const result = (verdict, unit = null, girV2 = null, changed = false) => Object.freeze({
    ok: verdict === 1,
    verdict,
    diagnostics: Object.freeze(diagnostics),
    verifiedUnit: verdict === 1 ? unit : null,
    afterHash: verdict === 1 && unit ? unit.afterHash : "",
    girV2: verdict === 1 ? girV2 : null,
    changed: verdict === 1 && changed,
    rewritten: verdict === 1 && changed,
  });
  const deny = (verdict, code, message) => {
    diagnostics.push(makeDiagnostic(code, message, file));
    return result(verdict === -1 ? -1 : 0);
  };
  try {
    if (!isPlainRecord(input)) return deny(-1, "FUNGI-OPT-004", "Backend emission refused: invalid admission input.");
    if (typeof input.file === "string" && input.file.length > 0) file = input.file;
    const {
      canonicalGirV2,
      postOptRewrite,
      verifiedUnit,
      backendTarget,
      declaredHashes = [],
      reverifyGirV2,
      allowFreshIdentity = false,
      requestOptions,
    } = input;

    const freshVerificationK3 = input.cachedAuthorization ? -1 : checkFreshBackendAuthorizationK3(requestOptions, postOptRewrite);
    if (freshVerificationK3 !== 1) {
      return deny(-1, "FUNGI-OPT-004", "Backend emission refused: cached authorization or verification bypass is forbidden.");
    }
    if (canonicalGirV2 === undefined || canonicalGirV2 === null) {
      return deny(0, "FUNGI-OPT-004", "Backend emission withheld: the actual GIR v2 program is required.");
    }
    const basic = validateGirV2BasicK3(canonicalGirV2);
    if (basic !== 1) return deny(basic, "FUNGI-OPT-001", "Backend emission refused: the actual GIR v2 program is invalid.");
    if (typeof backendTarget !== "string" || !Object.prototype.hasOwnProperty.call(BACKEND_BY_NAME, backendTarget)) {
      return deny(-1, "FUNGI-OPT-004", "Backend emission refused: unsupported backend target.");
    }
    if (postOptRewrite === undefined && verifiedUnit === undefined && allowFreshIdentity !== true) {
      return deny(0, "FUNGI-OPT-004", "Backend emission withheld: VerifiedUnit or a verified rewrite is required.");
    }
    if (postOptRewrite !== undefined && !isPlainRecord(postOptRewrite)) {
      return deny(-1, "FUNGI-OPT-001", "Backend emission refused: post-optimization rewrite descriptor is invalid.");
    }

    const canonicalHash = computeCanonicalGirV2Digest(canonicalGirV2);
    const before = postOptRewrite !== undefined && postOptRewrite.before !== undefined ? postOptRewrite.before : canonicalGirV2;
    const after = postOptRewrite !== undefined && postOptRewrite.after !== undefined ? postOptRewrite.after : canonicalGirV2;
    const witnesses = postOptRewrite !== undefined ? postOptRewrite.witnesses : [{ kind: "identity" }];
    const beforeHash = computeCanonicalGirV2Digest(before);
    const sourceMatchK3 = compareBoundDigests(canonicalHash, beforeHash);
    if (sourceMatchK3 !== 1) {
      return deny(sourceMatchK3, "FUNGI-OPT-004", "Backend emission refused: rewrite does not start from the actual compiled program.");
    }

    const validationOptions = { backendTarget, file };
    if (typeof reverifyGirV2 === "function") validationOptions.reverifyGirV2 = reverifyGirV2;
    const fresh = validatePostOptGirV2Rewrite(canonicalGirV2, after, witnesses, validationOptions);
    if (!fresh.ok) {
      diagnostics.push(...fresh.diagnostics);
      return result(fresh.verdict === -1 ? -1 : 0);
    }

    let rewriteMatchK3 = 1;
    if (postOptRewrite !== undefined) {
      const lineageFields = ["upgradedFrom", "sourceV1Hash", "sourceHash", "typeDeclarations", "apiDeclarations", "policyDeclarations"];
      for (let i = 0; i < lineageFields.length; i++) {
        const key = lineageFields[i];
        if (!sameCanonical(canonicalGirV2[key], after[key])) rewriteMatchK3 = -1;
      }
      if (postOptRewrite.backendTarget !== undefined && postOptRewrite.backendTarget !== backendTarget) rewriteMatchK3 = -1;
    }
    if (fresh.beforeHash !== canonicalHash) rewriteMatchK3 = -1;

    const emittedHash = computeCanonicalGirV2Digest(after);
    let emittedMatchK3 = compareBoundDigests(emittedHash, fresh.afterHash);
    if (!Array.isArray(declaredHashes)) return deny(-1, "FUNGI-OPT-004", "Backend emission refused: invalid declared digest list.");
    for (let i = 0; i < declaredHashes.length; i++) {
      const declared = declaredHashes[i];
      if (declared === undefined || declared === "") continue;
      if (normalizeDeclaredDigest(declared) !== emittedHash) emittedMatchK3 = -1;
    }

    const freshCheck = verifyBackendGirV2Unit(fresh.verifiedUnit, {
      expectedAfterHash: emittedHash,
      expectedBackendTarget: backendTarget,
      file,
    });
    let unitAdmissionK3 = freshCheck.ok ? 1 : freshCheck.verdict;
    if (!freshCheck.ok) diagnostics.push(...freshCheck.diagnostics);

    if (verifiedUnit !== undefined) {
      const suppliedCheck = verifyBackendGirV2Unit(verifiedUnit, {
        expectedAfterHash: emittedHash,
        expectedBackendTarget: backendTarget,
        file,
      });
      if (!suppliedCheck.ok) {
        diagnostics.push(...suppliedCheck.diagnostics);
        unitAdmissionK3 = suppliedCheck.verdict === -1 || unitAdmissionK3 === -1 ? -1 : 0;
      }
      if (suppliedCheck.ok && postOptRewrite !== undefined) {
        if (
          verifiedUnit.beforeHash !== canonicalHash ||
          verifiedUnit.witnessDigest !== fresh.witnessDigest
        ) rewriteMatchK3 = -1;
      }
      if (suppliedCheck.ok && postOptRewrite === undefined && verifiedUnit.beforeHash !== canonicalHash) {
        // A unit for a rewritten program is acceptable only when the actual program is its verified output.
        if (verifiedUnit.afterHash !== canonicalHash) rewriteMatchK3 = -1;
      }
    }

    const policy = loadPostOptGirValidatorPolicy();
    const verdict = policy.pogvBoundBackendGateK3(
      sourceMatchK3,
      unitAdmissionK3,
      emittedMatchK3,
      rewriteMatchK3,
      freshVerificationK3,
    );
    if (verdict !== 1) {
      if (diagnostics.length === 0) {
        diagnostics.push(makeDiagnostic("FUNGI-OPT-004", "Backend emission refused: VerifiedUnit is not bound to the exact emitted program.", file));
      }
      return result(verdict === 0 ? 0 : -1);
    }
    // Always release a unit minted by this invocation; never propagate cached authorization.
    return result(1, fresh.verifiedUnit, after, emittedHash !== canonicalHash);
  } catch {
    return deny(-1, "FUNGI-OPT-004", "Backend emission refused: bound GIR v2 verification failed.");
  }
}

// Final release check over the program that will actually be returned.
export function verifyReleasedBackendGirV2(unit, releasedGirV2, backendTarget, file = "input.fungi") {
  try {
    const policy = loadPostOptGirValidatorPolicy();
    const digest = computeCanonicalGirV2Digest(releasedGirV2);
    const check = verifyBackendGirV2Unit(unit, {
      expectedAfterHash: digest,
      expectedBackendTarget: backendTarget,
      file,
    });
    const match = compareBoundDigests(digest, isPlainRecord(unit) ? unit.afterHash : "");
    const verdict = policy.pogvBoundBackendGateK3(match, check.ok ? 1 : check.verdict, match, 1, 1);
    return Object.freeze({
      ok: verdict === 1,
      verdict: verdict === 1 || verdict === 0 ? verdict : -1,
      diagnostics: check.diagnostics,
    });
  } catch {
    return Object.freeze({
      ok: false,
      verdict: -1,
      diagnostics: Object.freeze([makeDiagnostic("FUNGI-OPT-004", "Backend release refused: emitted program verification failed.", file)]),
    });
  }
}

// --- Slice 93: WASM-independent SLIDE/VOK GIR v2 guard-verified admission gate ---
// Connects verified GIR v2 CFG guard placement, all-exit secret erasure, and full block-level
// lowering to the SLIDE/VOK handoff path without releasing authority or mutating SLIDE.

const FORBIDDEN_SLIDE_AUTHORITY_KEYS = Object.create(null);
FORBIDDEN_SLIDE_AUTHORITY_KEYS.lease = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.vokLease = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.vokDecision = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.decision = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.grant = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.receipt = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.admission = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.admissionToken = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.capabilityToken = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.executor = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.dispatch = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.allow = true;
FORBIDDEN_SLIDE_AUTHORITY_KEYS.authority = true;

const SLIDE_VOK_FRESHNESS_KEYS = Object.freeze([
  "freshSlideAdmission",
  "freshVokDecision",
  "freshVokLease",
  "linkedTerminalReceipt",
]);

function hasForbiddenSlideAuthorityField(value, depth) {
  if (depth > 8 || value === null || typeof value !== "object") return false;
  if (isProxy(value)) return true;
  const keys = Reflect.ownKeys(value);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (typeof k === "string" && FORBIDDEN_SLIDE_AUTHORITY_KEYS[k] === true) return true;
    const desc = Object.getOwnPropertyDescriptor(value, k);
    if (!desc || !("value" in desc)) return true;
    if (hasForbiddenSlideAuthorityField(desc.value, depth + 1)) return true;
  }
  return false;
}

function validateVokFreshnessFlagsK3(record) {
  if (!isPlainRecord(record)) return -1;
  if (hasForbiddenSlideAuthorityField(record, 0)) return -1;
  let verdict = 1;
  for (let i = 0; i < SLIDE_VOK_FRESHNESS_KEYS.length; i++) {
    const k = SLIDE_VOK_FRESHNESS_KEYS[i];
    const v = record[k];
    if (v === undefined) {
      if (verdict !== -1) verdict = 0;
    } else if (v !== true) {
      return -1;
    }
  }
  return verdict;
}

function computeSlideVokHandoffDigest(fields) {
  const parts = [
    SLIDE_VOK_GIR_V2_HANDOFF_SCHEMA,
    fields.backendTarget,
    fields.girV2Digest,
    fields.unitDigest,
    fields.slideRequestDigest,
    "authorityReleased=false",
    "admissionAuthority=false",
  ];
  let framed = "";
  for (let i = 0; i < parts.length; i++) {
    const p = String(parts[i]);
    framed += String(p.length) + ":" + p + "|";
  }
  return "sha256:" + sha256Hex(framed);
}

export function evaluateSlideVokGirV2Admission(input = {}) {
  const diagnostics = [];
  let file = "input.fungi";
  const policy = loadPostOptGirValidatorPolicy();
  const buildResult = (verdict, gates, releasedUnit = null, handoff = null) => Object.freeze({
    ok: verdict === 1,
    admit: verdict === 1,
    verdict,
    exit: policy.pogvExitK3(verdict),
    backendTarget: "slide",
    authorityReleased: false,
    admissionAuthority: false,
    verifiedUnit: verdict === 1 ? releasedUnit : null,
    handoff: verdict === 1 ? handoff : null,
    gates: Object.freeze(gates),
    diagnostics: Object.freeze(diagnostics),
  });

  try {
    if (!isPlainRecord(input)) {
      diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: input must be a plain record.", file));
      return buildResult(-1, { boundGirV2K3: -1, fullBlockLoweringK3: -1, cfgPlacementK3: -1, vokFreshnessK3: -1, authorityWithheldK3: -1 });
    }
    if (typeof input.file === "string" && input.file.length > 0) file = input.file;

    const {
      girV2,
      verifiedUnit,
      postOptRewrite,
      expectedGirV2Hash,
      slideRequest,
      vokFreshness,
      reverifyGirV2,
      requestOptions,
    } = input;

    const freshAuthK3 = input.cachedAuthorization ? -1 : checkFreshBackendAuthorizationK3(input, requestOptions, postOptRewrite, slideRequest, vokFreshness);
    let authorityWithheldK3 = 1;
    if (
      input.authorityReleased === true ||
      input.admissionAuthority === true ||
      input.requireVerifiedUnit === false ||
      (isPlainRecord(requestOptions) && requestOptions.requireVerifiedUnit === false) ||
      freshAuthK3 !== 1
    ) {
      authorityWithheldK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: cached authorization or pre-claimed authority is forbidden.", file));
    }
    if (slideRequest !== undefined && hasForbiddenSlideAuthorityField(slideRequest, 0)) {
      authorityWithheldK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: forbidden authority field present in slideRequest.", file));
    }
    if (vokFreshness !== undefined && hasForbiddenSlideAuthorityField(vokFreshness, 0)) {
      authorityWithheldK3 = -1;
      diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: forbidden authority field present in vokFreshness.", file));
    }

    const declaredHashes = [];
    if (expectedGirV2Hash !== undefined && expectedGirV2Hash !== "") declaredHashes.push(expectedGirV2Hash);
    if (isPlainRecord(slideRequest) && typeof slideRequest.artifactDigest === "string" && slideRequest.artifactDigest.length > 0) {
      declaredHashes.push(slideRequest.artifactDigest);
    }

    const bound = admitBoundBackendGirV2({
      canonicalGirV2: girV2,
      postOptRewrite,
      verifiedUnit,
      backendTarget: "slide",
      declaredHashes,
      allowFreshIdentity: false,
      reverifyGirV2,
      requestOptions: isPlainRecord(requestOptions) ? requestOptions : input,
      file,
    });
    if (!bound.ok) {
      for (let i = 0; i < bound.diagnostics.length; i++) diagnostics.push(bound.diagnostics[i]);
    }

    let boundGirV2K3 = bound.verdict;
    let releasedUnit = null;
    if (bound.ok && bound.verifiedUnit) {
      const relCheck = verifyReleasedBackendGirV2(bound.verifiedUnit, bound.girV2, "slide", file);
      if (!relCheck.ok) {
        boundGirV2K3 = relCheck.verdict === -1 ? -1 : 0;
        for (let i = 0; i < relCheck.diagnostics.length; i++) diagnostics.push(relCheck.diagnostics[i]);
      } else {
        releasedUnit = bound.verifiedUnit;
      }
    }

    let fullBlockLoweringK3 = 0;
    let cfgPlacementK3 = 0;
    const targetGirV2 = bound.ok && bound.girV2 ? bound.girV2 : (isPlainRecord(girV2) ? girV2 : null);
    if (targetGirV2 !== null && validateGirV2BasicK3(targetGirV2) === 1) {
      const fbl = checkFullBlockLowering(girV2, targetGirV2, diagnostics, file);
      fullBlockLoweringK3 = policy.pogvFullBlockLoweringGateK3(
        fbl.hasBlocksK3,
        fbl.loweringCompleteK3,
        fbl.guardsMaterializedK3,
      );
      const cfg = checkCfgGuardPlacement(girV2, targetGirV2, diagnostics, file);
      cfgPlacementK3 = policy.pogvCfgGuardPlacementK3(
        cfg.scrubAllExitsK3,
        cfg.fuelDominatesK3,
        cfg.thermalDominatesK3,
        cfg.ctNoSecretBranchK3,
        cfg.noDeadRelocationK3,
      );
    } else if (girV2 !== undefined && girV2 !== null) {
      fullBlockLoweringK3 = -1;
      cfgPlacementK3 = -1;
    }

    // Slice 95: Require a fresh, canonically verified, program-bound slideRequest.
    // Standalone vokFreshness without a bound slideRequest is refused fail-closed.
    let vokFreshnessK3 = 0;
    let slideRequestDigest = "";
    if (slideRequest === undefined || slideRequest === null) {
      if (vokFreshness !== undefined) {
        vokFreshnessK3 = -1;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: standalone vokFreshness without a program-bound slideRequest is forbidden.", file));
      } else {
        vokFreshnessK3 = 0;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission withheld: a program-bound slideRequest is required.", file));
      }
    } else if (
      !isPlainRecord(slideRequest) ||
      slideRequest.schema !== "galerina.tri-pipe.slide-admission-request.v1" ||
      slideRequest.kind !== "SLIDE_ADMISSION_REQUEST" ||
      slideRequest.status !== "REQUESTED_NOT_ADMITTED" ||
      slideRequest.authorityReleased !== false ||
      slideRequest.admissionAuthority !== false ||
      (slideRequest.proposalKind !== "PROPOSAL" && slideRequest.proposalKind !== "ATTEMPT_PROPOSAL") ||
      !isValidSha256Prefixed(slideRequest.proposalDigest) ||
      !isValidSha256Prefixed(slideRequest.requestDigest) ||
      !isValidSha256Prefixed(slideRequest.artifactDigest) ||
      !isPlainRecord(slideRequest.transfer) ||
      typeof slideRequest.transfer.schema !== "string" ||
      slideRequest.transfer.schema.length === 0 ||
      slideRequest.transfer.owner !== "galerina.tri-pipe" ||
      slideRequest.transfer.kind !== "route-proposal" ||
      slideRequest.transfer.digest !== slideRequest.proposalDigest
    ) {
      vokFreshnessK3 = -1;
      if (isPlainRecord(slideRequest) && (slideRequest.authorityReleased !== false || slideRequest.admissionAuthority !== false)) {
        authorityWithheldK3 = -1;
      }
      diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: malformed or authorizing slideRequest.", file));
    } else {
      const reqFreshK3 = validateVokFreshnessFlagsK3(slideRequest.requires);
      const canonicalReqEncoded = JSON.stringify({
        schema: "galerina.tri-pipe.slide-admission-request.v1",
        proposalKind: slideRequest.proposalKind,
        proposalDigest: slideRequest.proposalDigest,
        artifactDigest: slideRequest.artifactDigest,
        transfer: {
          schema: slideRequest.transfer.schema,
          owner: slideRequest.transfer.owner,
          kind: slideRequest.transfer.kind,
          digest: slideRequest.transfer.digest,
        },
        status: "REQUESTED_NOT_ADMITTED",
        requires: {
          freshSlideAdmission: true,
          freshVokDecision: true,
          freshVokLease: true,
          linkedTerminalReceipt: true,
        },
      });
      const expectedReqDigest = "sha256:" + sha256Hex(canonicalReqEncoded);
      if (reqFreshK3 !== 1) {
        vokFreshnessK3 = reqFreshK3;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: slideRequest.requires must demand fresh SLIDE admission, VOK decision, VOK lease, and linked terminal receipt.", file));
      } else if (slideRequest.requestDigest !== expectedReqDigest) {
        vokFreshnessK3 = -1;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: slideRequest.requestDigest failed canonical recomputation.", file));
      } else if (bound.ok && slideRequest.artifactDigest !== bound.afterHash) {
        vokFreshnessK3 = -1;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: slideRequest.artifactDigest does not match verified GIR v2 digest.", file));
      } else if (slideRequest.stale === true || input.slideRequestStale === true) {
        vokFreshnessK3 = 0;
        diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission withheld: slideRequest is stale.", file));
      } else if (input.requestAgeMs !== undefined) {
        const maxReqAge = input.maxRequestAgeMs === undefined ? 5000 : input.maxRequestAgeMs;
        if (!Number.isInteger(input.requestAgeMs) || input.requestAgeMs < 0 || !Number.isInteger(maxReqAge) || maxReqAge <= 0 || maxReqAge > 5000) {
          vokFreshnessK3 = -1;
          diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: invalid slideRequest age or loosened maxRequestAgeMs (> 5000ms).", file));
        } else if (input.requestAgeMs > maxReqAge) {
          vokFreshnessK3 = 0;
          diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission withheld: slideRequest exceeded maxRequestAgeMs.", file));
        } else {
          vokFreshnessK3 = 1;
          slideRequestDigest = slideRequest.requestDigest;
        }
      } else {
        vokFreshnessK3 = 1;
        slideRequestDigest = slideRequest.requestDigest;
      }
    }

    const verdict = policy.pogvSlideVokAdmissionGateK3(
      boundGirV2K3,
      fullBlockLoweringK3,
      cfgPlacementK3,
      vokFreshnessK3,
      authorityWithheldK3,
    );

    let handoff = null;
    if (verdict === 1 && releasedUnit) {
      const handoffDigest = computeSlideVokHandoffDigest({
        backendTarget: "slide",
        girV2Digest: releasedUnit.afterHash,
        unitDigest: releasedUnit.unitDigest,
        slideRequestDigest,
      });
      handoff = Object.freeze({
        schema: SLIDE_VOK_GIR_V2_HANDOFF_SCHEMA,
        backendTarget: "slide",
        girV2Digest: releasedUnit.afterHash,
        unitDigest: releasedUnit.unitDigest,
        slideRequestDigest,
        handoffDigest,
        requires: Object.freeze({
          freshSlideAdmission: true,
          freshVokDecision: true,
          freshVokLease: true,
          linkedTerminalReceipt: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
      });
    }

    return buildResult(
      verdict,
      { boundGirV2K3, fullBlockLoweringK3, cfgPlacementK3, vokFreshnessK3, authorityWithheldK3 },
      releasedUnit,
      handoff,
    );
  } catch {
    diagnostics.push(makeDiagnostic("FUNGI-OPT-008", "SLIDE/VOK admission refused: unexpected verification error.", file));
    return buildResult(-1, { boundGirV2K3: -1, fullBlockLoweringK3: -1, cfgPlacementK3: -1, vokFreshnessK3: -1, authorityWithheldK3: -1 });
  }
}
