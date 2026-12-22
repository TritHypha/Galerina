// Diagnostic helpers only. No host credentials, allocation, delivery or wipe authority.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile } from "../../../core/tensor-plugin/wasm/build.mjs";

const read = name => readFileSync(new URL("../../src/" + name + ".fungi", import.meta.url), "utf8").replaceAll("\r", "");
const sources = ["body-reader", "cleanup-evidence", "release-commit-point", "serve-gate"];

test("each packed diagnostic keeps values within one interval and rejects an already packed code", async () => {
  for (const name of sources) {
    const matches = [...read(name).matchAll(/^pure flow finish\([\s\S]*?^\{\n[\s\S]*?^\}/gm)];
    assert.equal(matches.length, 1, name);
    const { exports: api } = await compile("@version 1\n" + matches[0][0] + "\n", name + ".fungi");
    for (const code of [100, 101, 199, 200, -1, -100, -2147483648, 2147483548, 2147483647]) {
      for (const flag of [0, 1, 2, -1]) {
        assert.equal(api.finish(code, flag), 11, name + " unlisted " + code + "/" + flag);
      }
    }
    for (let code = 0; code < 100; code += 1) {
      assert.equal(api.finish(code, 0), code, name);
      assert.equal(api.finish(code, 1), code + 100, name);
      assert.equal(api.finish(code, 2), 11, name);
      assert.equal(api.finish(code, -1), 11, name);
    }
  }
});
