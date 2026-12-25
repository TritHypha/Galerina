import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runAudit, REPORT_PATH } from "../fungi-freshness-audit.mjs";

test("fungi-freshness-audit runs deterministically and reports 0 unresolved gaps", () => {
  const report = runAudit({ write: false });
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.audit, "fungi-freshness-audit");
  assert.ok(report.summary.packagesChecked >= 101);
  assert.ok(report.summary.totalTsFilesChecked >= 745);
  assert.equal(report.summary.pkgGitNewer, 0);
  assert.equal(report.summary.unresolvedGitNewer, 0);
  assert.equal(report.summary.unresolvedAll, 0);

  for (const f of report.flaggedFiles) {
    assert.ok(
      f.disposition === "ported-to-fungi" || f.disposition === "verified-parity-no-missing-code",
      `Unexpected disposition for ${f.tsPath}: ${f.disposition}`
    );
    assert.ok(f.notes.length > 0, `Missing disposition notes for ${f.tsPath}`);
  }
});

test("build/retirement/freshness-audit.json exists and matches live audit summary", () => {
  assert.equal(fs.existsSync(REPORT_PATH), true, "freshness-audit.json must exist");
  const onDisk = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
  const live = runAudit({ write: false });
  assert.deepEqual(onDisk.summary, live.summary);
  assert.equal(onDisk.summary.unresolvedGitNewer, 0);
  assert.equal(onDisk.summary.unresolvedAll, 0);
});
