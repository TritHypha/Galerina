import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {REPO, SRC, GALERINA, invoke} from "./harness.mjs";

const receipt = JSON.parse(readFileSync(new URL(
  "../../evidence/closure/S10-current-memory-review.json", import.meta.url), "utf8"));
const sha = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const expected = [
  ["1413-ingress", ["readChunks"], "ingressStageToken"],
  ["1414-custody", ["casBegin"], "custodyStageToken"],
  ["1415-release", ["reserveReleaseIdempotency", "commitReleaseIdempotency",
    "reconcileReleaseIdempotency"], "releaseStageToken"]
];

test("current synthetic review binds and replays the exact toolchain and stages", () => {
  assert.equal(receipt.schema, "galerina.s10.composed-run-receipt.v1");
  assert.equal(receipt.authorizing, false);
  assert.equal(receipt.productionClearance, false);
  assert.equal(receipt.realCredential, "UNKNOWN");
  assert.equal(receipt.toolchain.galerinaSha256, sha(GALERINA));
  assert.equal(receipt.composedUnit.path, "packages/fungi/memory/src/composed-route.fungi");
  assert.equal(receipt.composedUnit.sha256, sha(join(REPO, receipt.composedUnit.path)));
  assert.equal(receipt.stages.length, expected.length);
  const tokens = [];
  for (const [index, [stage, flows, classifier]] of expected.entries()) {
    const record = receipt.stages[index];
    assert.equal(record.stage, stage);
    assert.deepEqual(record.invocations.map(v => v.flow), flows);
    for (const unit of record.units) {
      assert.match(unit.path, /^packages\/fungi\/memory\/src\/[a-z0-9-]+\.fungi$/);
      assert.equal(unit.sha256, sha(join(REPO, unit.path)));
    }
    const values = [];
    for (const v of record.invocations) {
      assert.ok(record.units.some(unit => unit.path === v.file));
      const result = invoke(join(REPO, v.file), v.flow, v.args);
      assert.equal(result.status, 0, result.text);
      assert.equal(result.present, true);
      assert.equal(result.value, v.value);
      values.push(result.value);
    }
    const classified = invoke(join(SRC, "composed-route.fungi"), classifier, values);
    assert.equal(classified.status, 0, classified.text);
    assert.equal(classified.present, true);
    assert.equal(classified.value, record.token);
    tokens.push(classified.value);
  }
  const composed = invoke(join(SRC, "composed-route.fungi"), "composeRouteOutcome", tokens);
  assert.equal(composed.status, 0, composed.text);
  assert.equal(composed.present, true);
  assert.deepEqual(receipt.composed.tokens, tokens);
  assert.equal(receipt.composed.outcomeCode, composed.value);
  assert.equal(composed.value, 106);
  assert.equal(receipt.composed.outcome, "Indeterminate");
});
