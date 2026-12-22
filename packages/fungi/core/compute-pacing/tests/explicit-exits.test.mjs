import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile } from "../../tensor-plugin/wasm/build.mjs";

const name = "time_budget_slice.fungi";
const source = readFileSync(new URL("../" + name, import.meta.url), "utf8");
const { exports: planner } = await compile(source, name);

test("An impossible minimum pauses at every time boundary", () => {
  for (const [kind, target, limit] of [[1, 75, 150], [2, 18, 20]]) {
    for (const measured of [1, target - 1, target, target + 1, limit, limit + 1]) {
      const args = [kind, 100, measured, target, limit];
      const cap = measured < target ? 125 : 100;
      assert.equal(planner.planTimeBudgetSliceUnits(...args, cap + 1, 1000), 0);
      assert.equal(planner.planTimeBudgetSliceUnits(...args, cap, 1000), cap);
    }
  }
});

test("The batch remains inside the legal intersection or pauses", () => {
  let cells = 0;
  for (const [kind, target, limit] of [[1, 50, 50], [1, 100, 250], [2, 1, 1], [2, 18, 20]]) {
    for (const current of [1, 2, 3, 4, 99, 100, 19999999, 20000000]) {
      for (const measured of [1, Math.max(1, target - 1), target, target + 1, limit, limit + 1, 100000]) {
        const ceiling = measured < target ? Math.floor(5 * current / 4) : current;
        const demand = measured > limit ? Math.floor(current / 2) : Math.floor(current * target / measured);
        for (const low of [1, current, current + 1, ceiling, ceiling + 1]) {
          for (const high of [1, current, ceiling, 1000000000]) {
            const upper = Math.min(ceiling, high);
            const expected = low > upper ? 0 : Math.max(low, Math.min(upper, demand));
            const args = [kind, current, measured, target, limit, low, high];
            assert.equal(planner.planTimeBudgetSliceUnits(...args), expected, args.join(","));
            cells += 1;
          }
        }
      }
    }
  }
  assert.equal(cells, 4480);
});

for (const [bound, measured, minimum, unsafe] of [
  ["growthCapUnits", 5, 126, 125], ["currentUnits", 75, 101, 101], ["currentUnits", 200, 101, 101],
]) {
  test(`Dropping the minimum guard is observable at ${measured} ms`, async () => {
    const guard = `if minUnits > ${bound} { return 0 }`;
    const args = [1, 100, measured, 75, 150, minimum, 1000];
    assert.equal(planner.planTimeBudgetSliceUnits(...args), 0);
    assert.equal(source.split(guard).length, 2);
    const variant = source.replace(guard, "");
    assert.notEqual(variant, source);
    const mutant = await compile(variant, name);
    assert.equal(mutant.exports.planTimeBudgetSliceUnits(...args), unsafe);
  });
}
