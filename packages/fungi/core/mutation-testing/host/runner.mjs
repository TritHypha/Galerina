// runner.mjs — Isolated temp-dir .fungi -> .wasm mutation runner.
// Compiles every mutant from a copy in an OS temp directory, verifies zero-import WASM,
// judges kills strictly by behavioral observations (never SHA-256 / byte-identity pins),
// fails closed on compile errors / timeouts / traps, separates behavioral vs equivalent
// mutants, and verifies source restore & SHA-256 re-hash integrity after cleanup.
// Zero packages-ts imports, zero JS regexes, zero Set/Map.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  b,
  callObservations,
  callPolicy,
  isSafeI32,
  scrubInstanceMemory,
  sha256Hex,
} from "./_k3.mjs";
import {
  FAULT_CLASS_NAMES,
  MUTANT_KIND,
  MUTANT_STATE_NAMES,
  evaluateCatalogueCoverageK3,
  validateCatalogue,
} from "./catalogue.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GALERINA_CLI = path.resolve(HERE, "../../../../../galerina.mjs");
const DEFAULT_TIMEOUT_MS = 15000;

function compileFungiInTempDir(rootTempDir, caseName, sourceText, timeoutMs) {
  const caseDir = fs.mkdtempSync(path.join(rootTempDir, caseName + "-"));
  const fungiPath = path.join(caseDir, "case.fungi");
  fs.writeFileSync(fungiPath, sourceText, { encoding: "utf8", flag: "wx" });

  let timedOut = false;
  let compileOk = false;
  let wasmBytes = null;
  let errorCode = "";

  try {
    execFileSync(process.execPath, [GALERINA_CLI, "build", fungiPath], {
      cwd: caseDir,
      timeout: timeoutMs,
      stdio: "pipe",
      windowsHide: true,
    });
    const wasmPath = path.join(caseDir, "build", "case.wasm");
    if (fs.existsSync(wasmPath)) {
      wasmBytes = fs.readFileSync(wasmPath);
      compileOk = true;
    }
  } catch (err) {
    if (err && (err.code === "ETIMEDOUT" || err.killed === true)) {
      timedOut = true;
      errorCode = "TIMEOUT";
    } else {
      errorCode = "COMPILE_ERROR";
    }
  }

  return { compileOk, timedOut, wasmBytes, errorCode };
}

function invokePureWasmFlow(wasmBytes, flowName, args) {
  let mod;
  let inst;
  try {
    mod = new WebAssembly.Module(wasmBytes);
  } catch {
    return {
      importCount: -1,
      exportPresent: false,
      arityMatched: false,
      trapped: true,
      trapReasonZero: false,
      value: 0,
    };
  }
  const importCount = WebAssembly.Module.imports(mod).length;
  if (importCount !== 0) {
    return {
      importCount,
      exportPresent: false,
      arityMatched: false,
      trapped: false,
      trapReasonZero: true,
      value: 0,
    };
  }
  try {
    inst = new WebAssembly.Instance(mod);
  } catch {
    return {
      importCount: 0,
      exportPresent: false,
      arityMatched: false,
      trapped: true,
      trapReasonZero: false,
      value: 0,
    };
  }
  const exportsObj = inst.exports;
  try {
    const fn = exportsObj[flowName];
    if (typeof fn !== "function") {
      return {
        importCount: 0,
        exportPresent: false,
        arityMatched: false,
        trapped: false,
        trapReasonZero: true,
        value: 0,
      };
    }
    if (fn.length !== args.length) {
      return {
        importCount: 0,
        exportPresent: true,
        arityMatched: false,
        trapped: false,
        trapReasonZero: true,
        value: 0,
      };
    }
    const resetTrap = exportsObj.__fungi_trap_reason_reset;
    if (typeof resetTrap === "function") resetTrap();
    const actual = fn(...args);
    const getTrap = exportsObj.__fungi_trap_reason_get;
    const trapReason = typeof getTrap === "function" ? getTrap() : 0;
    const trapReasonZero = trapReason === 0;
    if (!trapReasonZero || !isSafeI32(actual)) {
      return {
        importCount: 0,
        exportPresent: true,
        arityMatched: true,
        trapped: true,
        trapReasonZero,
        value: 0,
      };
    }
    return {
      importCount: 0,
      exportPresent: true,
      arityMatched: true,
      trapped: false,
      trapReasonZero: true,
      value: actual,
    };
  } catch {
    return {
      importCount: 0,
      exportPresent: true,
      arityMatched: true,
      trapped: true,
      trapReasonZero: false,
      value: 0,
    };
  } finally {
    scrubInstanceMemory(exportsObj);
  }
}

export function runMutationSuite(options) {
  const sourcePath = options && options.sourcePath;
  const claims = options && options.claims;
  const timeoutMs = options && typeof options.timeoutMs === "number" && options.timeoutMs > 0
    ? options.timeoutMs
    : DEFAULT_TIMEOUT_MS;

  if (typeof sourcePath !== "string" || sourcePath.length === 0 || !fs.existsSync(sourcePath)) {
    return Object.freeze({
      admissionK3: 0,
      killScoreBps: -1,
      error: "SOURCE_NOT_FOUND",
      behavioral: Object.freeze({ total: 0, killed: 0, survived: 0, unresolved: 0, results: Object.freeze([]) }),
      equivalent: Object.freeze({ total: 0, confirmed: 0, disproved: 0, results: Object.freeze([]) }),
      catalogueCoverageK3: -1,
      restoreReceipt: Object.freeze({ integrityK3: 0, preSha256: "", postSha256: "", tempDirCleaned: false }),
      claims: Object.freeze([]),
    });
  }

  if (!validateCatalogue(claims)) {
    return Object.freeze({
      admissionK3: -1,
      killScoreBps: -1,
      error: "INVALID_CATALOGUE",
      behavioral: Object.freeze({ total: 0, killed: 0, survived: 0, unresolved: 0, results: Object.freeze([]) }),
      equivalent: Object.freeze({ total: 0, confirmed: 0, disproved: 0, results: Object.freeze([]) }),
      catalogueCoverageK3: -1,
      restoreReceipt: Object.freeze({ integrityK3: 1, preSha256: "", postSha256: "", tempDirCleaned: true }),
      claims: Object.freeze([]),
    });
  }

  const preBytes = fs.readFileSync(sourcePath);
  const preSha256 = sha256Hex(preBytes);
  const sourceText = preBytes.toString("utf8").replaceAll("\r\n", "\n");
  const rootTempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fungi-mut-"));

  const behavioralResults = [];
  const equivalentResults = [];
  const allResults = [];

  let behavioralKilled = 0;
  let behavioralSurvived = 0;
  let unresolvedCount = 0;
  let equivalentConfirmed = 0;
  let equivalentDisproved = 0;
  let tempDirCleaned = false;

  try {
    const baselineBuild = compileFungiInTempDir(rootTempDir, "baseline", sourceText, timeoutMs);

    for (let i = 0; i < claims.length; i++) {
      const claim = claims[i];
      const kind = claim.kind === undefined ? MUTANT_KIND.BEHAVIORAL : claim.kind;
      const pinOnlyFailure = claim.pinOnlyFailure === true;
      const firstAt = sourceText.indexOf(claim.find);
      const uniqueMatch = firstAt >= 0 && firstAt === sourceText.lastIndexOf(claim.find);

      let compileOk = false;
      let timedOut = false;
      let trappedOrRuntimeErr = false;
      let signatureMatched = false;
      let baselineMatched = false;
      let behavioralDiffObserved = false;
      let predictedDiffMatched = false;
      let baselineValue = null;
      let mutantValue = null;
      let observationEvidence = 0;
      let observationExit = -1;

      if (uniqueMatch && baselineBuild.compileOk && !baselineBuild.timedOut && baselineBuild.wasmBytes) {
        const baseRun = invokePureWasmFlow(baselineBuild.wasmBytes, claim.flow, claim.args);
        const baseGate = callPolicy(
          "wasmZeroImportGateK3",
          1,
          baseRun.importCount,
          b(baseRun.exportPresent),
          b(baseRun.arityMatched),
          b(baseRun.trapReasonZero),
        );
        if (baseGate === 1 && !baseRun.trapped && baseRun.value === claim.expected) {
          baselineMatched = true;
          baselineValue = baseRun.value;
        }

        const mutatedText = sourceText.slice(0, firstAt) + claim.edit + sourceText.slice(firstAt + claim.find.length);
        const mutBuild = compileFungiInTempDir(rootTempDir, "mut-" + i, mutatedText, timeoutMs);
        compileOk = mutBuild.compileOk;
        timedOut = mutBuild.timedOut;

        if (compileOk && !timedOut && mutBuild.wasmBytes) {
          const mutRun = invokePureWasmFlow(mutBuild.wasmBytes, claim.flow, claim.args);
          const mutGate = callPolicy(
            "wasmZeroImportGateK3",
            1,
            mutRun.importCount,
            b(mutRun.exportPresent),
            b(mutRun.arityMatched),
            b(mutRun.trapReasonZero),
          );
          signatureMatched = mutRun.exportPresent && mutRun.arityMatched && mutRun.importCount === 0;
          trappedOrRuntimeErr = mutRun.trapped || mutGate !== 1;
          if (!trappedOrRuntimeErr && signatureMatched) {
            mutantValue = mutRun.value;
            behavioralDiffObserved = baselineMatched && mutantValue !== baselineValue;
            if (kind === MUTANT_KIND.BEHAVIORAL && baselineMatched) {
              predictedDiffMatched = mutantValue === claim.predictedFault;
              observationEvidence = callObservations(
                "mutationEvidence",
                baselineValue,
                mutantValue,
                claim.expected,
                claim.predictedFault,
              );
              observationExit = callObservations("mutationExit", observationEvidence);
            }
          }
        }
      } else if (baselineBuild.timedOut) {
        timedOut = true;
      }

      const stateCode = callPolicy(
        "classifyMutantStateCode",
        b(compileOk),
        b(timedOut),
        b(trappedOrRuntimeErr),
        b(signatureMatched),
        b(baselineMatched),
        b(behavioralDiffObserved),
        b(predictedDiffMatched),
        b(pinOnlyFailure),
        kind,
      );
      const verdictK3 = callPolicy(
        "classifyMutantOutcomeK3",
        b(compileOk),
        b(timedOut),
        b(trappedOrRuntimeErr),
        b(signatureMatched),
        b(baselineMatched),
        b(behavioralDiffObserved),
        b(predictedDiffMatched),
        b(pinOnlyFailure),
        kind,
      );

      const record = Object.freeze({
        id: claim.id,
        faultClass: claim.faultClass,
        faultClassName: FAULT_CLASS_NAMES[claim.faultClass] || "UNKNOWN",
        kind,
        kindName: kind === MUTANT_KIND.EQUIVALENT ? "EQUIVALENT" : "BEHAVIORAL",
        flow: claim.flow,
        stateCode,
        stateName: MUTANT_STATE_NAMES[stateCode] || "UNRESOLVED_INVALID_INPUT",
        verdictK3,
        baselineValue,
        mutantValue,
        expected: claim.expected,
        predictedFault: kind === MUTANT_KIND.BEHAVIORAL ? claim.predictedFault : null,
        observationEvidence,
        observationExit,
      });

      allResults.push(record);
      if (kind === MUTANT_KIND.EQUIVALENT) {
        equivalentResults.push(record);
        if (stateCode === 10) equivalentConfirmed += 1;
        else if (stateCode === 11) equivalentDisproved += 1;
        else unresolvedCount += 1;
      } else {
        behavioralResults.push(record);
        if (stateCode === 1) behavioralKilled += 1;
        else if (stateCode === 2 || stateCode === 9) behavioralSurvived += 1;
        else unresolvedCount += 1;
      }
    }
  } finally {
    try {
      fs.rmSync(rootTempDir, { recursive: true, force: true });
      tempDirCleaned = !fs.existsSync(rootTempDir);
    } catch {
      tempDirCleaned = false;
    }
  }

  const postBytes = fs.readFileSync(sourcePath);
  const postSha256 = sha256Hex(postBytes);
  const preHashMatchPostHash = preSha256 === postSha256;
  const restoreIntegrityK3 = callPolicy(
    "sourceRestoreIntegrityK3",
    1,
    b(preHashMatchPostHash),
    b(preHashMatchPostHash),
    b(tempDirCleaned),
  );

  const behavioralTotal = behavioralResults.length;
  const admissionK3 = callPolicy(
    "suiteAdmissionK3",
    behavioralTotal,
    behavioralKilled,
    behavioralSurvived,
    unresolvedCount,
    equivalentConfirmed,
    equivalentDisproved,
    restoreIntegrityK3,
  );
  const killScoreBps = callPolicy(
    "behavioralKillScoreBps",
    behavioralKilled,
    behavioralSurvived,
    unresolvedCount,
  );
  const catalogueCoverageK3 = evaluateCatalogueCoverageK3(claims);

  return Object.freeze({
    admissionK3,
    killScoreBps,
    behavioral: Object.freeze({
      total: behavioralTotal,
      killed: behavioralKilled,
      survived: behavioralSurvived,
      unresolved: unresolvedCount,
      results: Object.freeze(behavioralResults),
    }),
    equivalent: Object.freeze({
      total: equivalentResults.length,
      confirmed: equivalentConfirmed,
      disproved: equivalentDisproved,
      results: Object.freeze(equivalentResults),
    }),
    catalogueCoverageK3,
    restoreReceipt: Object.freeze({
      integrityK3: restoreIntegrityK3,
      preSha256,
      postSha256,
      tempDirCleaned,
    }),
    claims: Object.freeze(allResults),
  });
}
