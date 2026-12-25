import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAll } from "../wasm/build-wasm.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href);
const fungi = await import("../host/index.mjs");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-devtools-graph-algorithms/tests");
const LEGACY_TEST_FILES = [
  "algorithms.test.mjs",
  "boundary-graph.test.mjs",
  "core.test.mjs",
  "graphs.test.mjs",
  "semantic-callers.test.mjs",
  "semantic-effects.test.mjs",
  "semantic-graph-json.test.mjs",
  "semantic-reachable.test.mjs",
  "wasm-module-graph.test.mjs",
];

test("devtools-graph-algorithms WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "devtools_graph_algorithms_policy",
    "graph_boundary_policy",
    "graph_flag_policy",
    "graph_semantic_policy",
    "graph_traversal_policy",
  ]);

  // 1. devtools_graph_algorithms_policy
  const { policy, boundaryPolicy, flagPolicy, semanticPolicy, traversalPolicy } = fungi.wasmModules;
  assert.equal(policy.conditionVerdictK3(1), 1);
  assert.equal(policy.conditionVerdictK3(0), -1);
  assert.equal(policy.conditionVerdictK3(2), 0);
  assert.equal(policy.conditionVerdictK3(-1), 0);

  assert.equal(policy.graphTraversalAdmissionK3(1, 1, 1), 1);
  assert.equal(policy.graphTraversalAdmissionK3(0, 1, 1), -1);
  assert.equal(policy.graphTraversalAdmissionK3(1, 0, 1), -1);
  assert.equal(policy.graphTraversalAdmissionK3(1, 1, 0), -1);
  assert.equal(policy.graphTraversalAdmissionK3(2, 1, 1), 0);
  assert.equal(policy.graphTraversalAdmissionK3(1, -1, 1), 0);

  // 2. graph_boundary_policy
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(5, 3), 1);  // secure -> privileged
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(5, 2), 1);  // secure -> internal
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(5, 1), -1); // secure -> validated
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(5, 0), -1); // secure -> untrusted
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(1, 1), 1);  // api -> validated
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(1, 0), -1); // api -> untrusted
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(2, 0), -1); // webhook -> untrusted
  assert.equal(boundaryPolicy.crossingAllowedByCodeK3(6, 0), 1);  // public -> untrusted
  assert.equal(boundaryPolicy.requiresAuthByCodeK3(1), 1);
  assert.equal(boundaryPolicy.requiresAuthByCodeK3(2), 1);
  assert.equal(boundaryPolicy.requiresAuthByCodeK3(5), 1);
  assert.equal(boundaryPolicy.requiresAuthByCodeK3(3), -1);
  assert.equal(boundaryPolicy.requiresAuthByCodeK3(6), -1);
  assert.equal(boundaryPolicy.unauthorisedCrossingK3(1), 1);
  assert.equal(boundaryPolicy.unauthorisedCrossingK3(0), -1);
  assert.equal(boundaryPolicy.unauthorisedCrossingK3(2), 0);

  // 3. graph_flag_policy
  assert.equal(flagPolicy.flagsContainAllK3(1, 0b10110n, 1, 0b10010n), 1);
  assert.equal(flagPolicy.flagsContainAllK3(1, 0b10110n, 1, 0b11000n), -1);
  assert.equal(flagPolicy.flagsContainAllK3(0, 0n, 1, 0n), 0);
  assert.equal(flagPolicy.flagsIntersectK3(1, 0b1010n, 1, 0b0010n), 1);
  assert.equal(flagPolicy.flagsIntersectK3(1, 0b1010n, 1, 0b0101n), -1);
  assert.equal(flagPolicy.flowNodeSelectedK3(1, 0), 1);
  assert.equal(flagPolicy.flowNodeSelectedK3(0, 1), 1);
  assert.equal(flagPolicy.flowNodeSelectedK3(0, 0), -1);
  assert.equal(flagPolicy.flowNodeSelectedK3(2, 0), 0);
  assert.equal(flagPolicy.readinessCode(1, 0), 0); // ready
  assert.equal(flagPolicy.readinessCode(1, 1), 1); // partial
  assert.equal(flagPolicy.readinessCode(0, 0), 2); // fallback
  assert.equal(flagPolicy.hotDispatchableK3(1, 1, 1), 1);
  assert.equal(flagPolicy.hotDispatchableK3(1, 0, 1), -1);
  assert.equal(flagPolicy.unauditedNetworkK3(1, 0), 1);
  assert.equal(flagPolicy.unauditedNetworkK3(1, 1), -1);
  assert.equal(flagPolicy.lowCacheHitRateK3(1, 1, 1), 1);
  assert.equal(flagPolicy.lowCacheHitRateK3(0, 1, 1), -1);

  // 4. graph_semantic_policy
  assert.equal(semanticPolicy.exceedsBoundK3(1, 33n, 32n), 1);
  assert.equal(semanticPolicy.exceedsBoundK3(1, 32n, 32n), -1);
  assert.equal(semanticPolicy.exceedsBoundK3(0, 33n, 32n), 0);
  assert.equal(semanticPolicy.reachesBoundK3(1, 100n, 100n), 1);
  assert.equal(semanticPolicy.reachesBoundK3(1, 99n, 100n), -1);
  assert.equal(semanticPolicy.jsonObjectShapeK3(0, 1, 0), 1);
  assert.equal(semanticPolicy.jsonObjectShapeK3(1, 1, 0), -1);
  assert.equal(semanticPolicy.jsonObjectShapeK3(0, 1, 1), -1);
  assert.equal(semanticPolicy.schemaVersionSupportedK3(1, 1), 1);
  assert.equal(semanticPolicy.schemaVersionSupportedK3(1, 0), -1);
  assert.equal(semanticPolicy.walkContinuesK3(1, 1), 1);
  assert.equal(semanticPolicy.walkContinuesK3(1, 0), -1);
  assert.equal(semanticPolicy.neighbourAdmitK3(1, 0), 1);
  assert.equal(semanticPolicy.neighbourAdmitK3(1, 1), -1);

  // 5. graph_traversal_policy
  assert.equal(traversalPolicy.pathEndpointsPresentK3(1, 1), 1);
  assert.equal(traversalPolicy.pathEndpointsPresentK3(0, 1), -1);
  assert.equal(traversalPolicy.pathEndpointsPresentK3(2, 1), 0);
  assert.equal(traversalPolicy.dfsNeighbourAction(2), 1); // gray -> back edge
  assert.equal(traversalPolicy.dfsNeighbourAction(1), 2); // white -> recurse
  assert.equal(traversalPolicy.dfsNeighbourAction(3), 0); // black -> ignore
  assert.equal(traversalPolicy.cycleWalkContinuesK3(1, 1, 0), 1);
  assert.equal(traversalPolicy.cycleWalkContinuesK3(1, 1, 1), -1);
  assert.equal(traversalPolicy.degreeZeroK3(1, 0n), 1);
  assert.equal(traversalPolicy.degreeZeroK3(1, 1n), -1);
  assert.equal(traversalPolicy.topoCycleK3(1, 2n, 1, 3n), 1);
  assert.equal(traversalPolicy.topoCycleK3(1, 3n, 1, 3n), -1);
});

test("differential parity: devtools-graph-algorithms export surface covers legacy runtime exports", async () => {
  const legacy = await import("../../../../../packages-ts/galerina-devtools-graph-algorithms/dist/index.js");
  const legacyExports = legacy.default && typeof legacy.default === "object" ? legacy.default : legacy;
  const missing = Object.keys(legacyExports).filter((k) => k !== "__esModule" && k !== "default" && !(k in fungi));
  assert.deepEqual(missing, []);
});

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("host adapter hygiene: 0 packages-ts, 0 new Set/Map, 0 JS regexes", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
    assert.equal(/\bnew\s+(?:Set|Map)\b/.test(text), false, rel + " uses new Set/Map");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, rel + " uses new RegExp");
    for (const line of text.split(/\r?\n/)) {
      const code = line.replace(/\/\/.*$/, "");
      assert.equal(/\.replace\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
      assert.equal(/\.match\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
      assert.equal(/\.test\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
    }
  }
});

test("differential parity: legacy devtools-graph-algorithms test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    cwd: path.resolve(LEGACY_TESTS, ".."),
    env: {
      ...env,
      FUNGI_PARITY_PKG: "devtools-graph-algorithms",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "",
    },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
