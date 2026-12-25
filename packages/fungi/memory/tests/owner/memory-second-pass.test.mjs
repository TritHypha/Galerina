import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {buildEnvMode} from "../../wasm/env-mode.mjs";
import {buildPlatformCeiling} from "../../wasm/platform-ceiling.mjs";
import {buildLedgerFile} from "../../wasm/ledger-file.mjs";
import {buildFolderAudit} from "../../wasm/folder-audit.mjs";

async function gateOf(file) {
  const source = readFileSync(new URL("../../src/" + file, import.meta.url), "utf8");
  return (await compile(source, file)).exports;
}

const env = await gateOf("env-mode.fungi");
const ceiling = await gateOf("platform-ceiling.fungi");
const ledger = await gateOf("owner-ledger-file.fungi");
const folder = await gateOf("memory-folder-audit.fungi");

function ownModeOracle(isLinux, hasEuid, isFile, nlinkOne, uidSafe, modeSafe, uidMatches, groupOtherClear) {
  if (isLinux !== 1 || hasEuid !== 1) return 2;
  if (isFile !== 1 || nlinkOne !== 1 || uidSafe !== 1 || modeSafe !== 1) return 2;
  if (uidMatches !== 1 || groupOtherClear !== 1) return 1;
  return 0;
}
function worseOracle(caller, own) {
  if (caller !== 0 && caller !== 1 && caller !== 2) return caller;
  if (caller === 1 || own === 1) return 1;
  if (caller === 2 || own === 2) return 2;
  return 0;
}
function ledgerOracle(isFile, nlinkOne, inoNonzero, sizeWithinCap, sizeEmpty, creating, isLinux, uidMatches, mode0600) {
  if (isFile !== 1 || nlinkOne !== 1 || inoNonzero !== 1 || sizeWithinCap !== 1) return 0;
  if (sizeEmpty !== creating) return 0;
  if (isLinux === 1 && (uidMatches !== 1 || mode0600 !== 1)) return 0;
  return 1;
}

test("new memory wasm modules rebuild identically with zero imports", async () => {
  const jobs = [
    [buildEnvMode, "env_mode.wasm"],
    [buildPlatformCeiling, "platform_ceiling.wasm"],
    [buildLedgerFile, "owner_ledger_file.wasm"],
    [buildFolderAudit, "memory_folder_audit.wasm"],
  ];
  for (const [build, name] of jobs) {
    const a = await build();
    const b = await build();
    assert.deepEqual(a, b);
    assert.deepEqual(a, readFileSync(new URL("../../wasm/" + name, import.meta.url)));
    assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(a)).length, 0);
  }
});

test("env mode classes match the prior host classification", () => {
  const bits = [0, 1];
  let cases = 0;
  for (const isLinux of bits)
  for (const hasEuid of bits)
  for (const isFile of bits)
  for (const nlinkOne of bits)
  for (const uidSafe of bits)
  for (const modeSafe of bits)
  for (const uidMatches of bits)
  for (const groupOtherClear of bits) {
    const args = [isLinux, hasEuid, isFile, nlinkOne, uidSafe, modeSafe, uidMatches, groupOtherClear];
    assert.equal(env.envOwnModeClass(...args), ownModeOracle(...args), JSON.stringify(args));
    cases++;
  }
  assert.equal(cases, 256);
  for (const caller of [-3, -1, 0, 1, 2, 3, 9])
  for (const own of [-1, 0, 1, 2, 3]) {
    assert.equal(env.envWorseModeClass(caller, own), worseOracle(caller, own), JSON.stringify([caller, own]));
  }
});

test("platform ceiling admission and limit kind match the prior host gate", () => {
  for (const profileReady of [0, 1])
  for (const ceilingSafe of [0, 1])
  for (const value of [-1, 0, 1, 2147483647, 2147483647])
  for (const isolationUnproven of [0, 1]) {
    let expected = 0;
    if (profileReady === 1 && ceilingSafe === 1 && value >= 1 && value <= 2147483647 && isolationUnproven === 1) expected = 1;
    assert.equal(ceiling.platformCeilingAdmitK3(profileReady, ceilingSafe, value, isolationUnproven), expected);
  }
  assert.equal(ceiling.platformLimitKind(1), 2);
  assert.equal(ceiling.platformLimitKind(0), 1);
  assert.equal(ceiling.platformLimitKind(2), 0);
});

test("ledger file evidence matches the prior host checks", () => {
  const bits = [0, 1];
  let cases = 0;
  for (const isFile of bits)
  for (const nlinkOne of bits)
  for (const inoNonzero of bits)
  for (const sizeWithinCap of bits)
  for (const sizeEmpty of bits)
  for (const creating of bits)
  for (const isLinux of bits)
  for (const uidMatches of bits)
  for (const mode0600 of bits) {
    const args = [isFile, nlinkOne, inoNonzero, sizeWithinCap, sizeEmpty, creating, isLinux, uidMatches, mode0600];
    assert.equal(ledger.ledgerFileEvidenceK3(...args), ledgerOracle(...args), JSON.stringify(args));
    cases++;
  }
  assert.equal(cases, 512);
});

test("folder audit outcomes stay fail-closed", () => {
  assert.equal(folder.folderRootOutcome(0, 0), 0);
  assert.equal(folder.folderRootOutcome(0, 1), 0);
  assert.equal(folder.folderRootOutcome(1, 0), -1);
  assert.equal(folder.folderRootOutcome(1, 1), 1);
  assert.equal(folder.folderWalkOutcome(1, 0), 1);
  assert.equal(folder.folderWalkOutcome(1, 3), -1);
  assert.equal(folder.folderWalkOutcome(0, 0), 0);
  assert.equal(folder.folderWalkOutcome(-1, 0), -1);
  assert.equal(folder.folderWalkOutcome(1, -1), -1);
  assert.equal(folder.folderEntryClass(0, 1, 1, 0), 2);
  assert.equal(folder.folderEntryClass(1, 0, 0, 1), 1);
  assert.equal(folder.folderEntryClass(0, 0, 1, 0), 3);
  assert.equal(folder.folderEntryClass(0, 0, 0, 1), 4);
  assert.equal(folder.folderEntryClass(0, 0, 0, 0), 0);
});

test("negative controls catch a fail-open mode and a raised ledger admission", async () => {
  const envSource = readFileSync(new URL("../../src/env-mode.fungi", import.meta.url), "utf8");
  const guard = "if uidMatches != 1 { return 1 }";
  assert.equal(envSource.split(guard).length, 2);
  const mutant = await compile(envSource.replace(guard, "if uidMatches != 1 { return 0 }"), "env-mode-mutant.fungi");
  assert.equal(env.envOwnModeClass(1, 1, 1, 1, 1, 1, 0, 1), 1);
  assert.equal(mutant.exports.envOwnModeClass(1, 1, 1, 1, 1, 1, 0, 1), 0);

  const ledgerSource = readFileSync(new URL("../../src/owner-ledger-file.fungi", import.meta.url), "utf8");
  const modeGuard = "if mode0600 != 1 { return 0 }";
  assert.equal(ledgerSource.split(modeGuard).length, 2);
  const ledgerMutant = await compile(ledgerSource.replace(modeGuard, "if mode0600 != 1 { return 1 }"), "ledger-mutant.fungi");
  assert.equal(ledger.ledgerFileEvidenceK3(1, 1, 1, 1, 0, 0, 1, 1, 0), 0);
  assert.equal(ledgerMutant.exports.ledgerFileEvidenceK3(1, 1, 1, 1, 0, 0, 1, 1, 0), 1);
});
