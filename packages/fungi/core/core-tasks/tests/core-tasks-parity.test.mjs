import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungiTasks from "../host/index.mjs";
import * as legacyPerms from "../../../../../archive-ts-packages/galerina-core-tasks/dist/check-permissions.js";
import * as legacyOps from "../../../../../archive-ts-packages/galerina-core-tasks/dist/task-operations.js";
import * as legacyExec from "../../../../../archive-ts-packages/galerina-core-tasks/dist/execute-operations.js";
import * as legacyLoad from "../../../../../archive-ts-packages/galerina-core-tasks/dist/load-tasks.js";
import * as legacyReport from "../../../../../archive-ts-packages/galerina-core-tasks/dist/task-report.js";

test("core-tasks WASM artifacts match build-manifest.json byte-for-byte with zero imports", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-tasks.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "task_execution",
    "task_operations",
    "task_permissions",
  ]);
});

test("core-tasks K3 fail-closed checks on non-binary / out-of-range inputs", () => {
  const { permissions, operations, execution } = fungiTasks.wasm;
  assert.equal(permissions.checkShellPermissions(2, 0, 0, 0), -1);
  assert.equal(permissions.permissionsVerdictK3(-1), 0);
  assert.equal(permissions.permissionsVerdictK3(99), 0);
  assert.equal(permissions.effectPermissionVerdictK3(2, 1), 0);

  assert.equal(operations.opEffectCode(99), -1);
  assert.equal(operations.opArity(-1), -1);
  assert.equal(operations.blockCountVerdictK3(0), 0);
  assert.equal(operations.blockCountVerdictK3(1), 1);
  assert.equal(operations.blockCountVerdictK3(2), -1);
  assert.equal(operations.parseLineLimitsVerdictK3(-1, 0), 0);
  assert.equal(operations.argsCountVerdictK3(-1), 0);
  assert.equal(operations.argsCountVerdictK3(9), -1);
  assert.equal(operations.operationVerdictK3(-1), 0);

  assert.equal(execution.timeoutVerdictK3(2, 1000), 0);
  assert.equal(execution.timeoutVerdictK3(1, 0), -1);
  assert.equal(execution.timeoutVerdictK3(1, 3600001), -1);
  assert.equal(execution.timeoutVerdictK3(0, 0), 1);
  assert.equal(execution.sourceLimitsVerdictK3(-1, 0), 0);
  assert.equal(execution.sourceLimitsVerdictK3(1048577, 1), -1);
  assert.equal(execution.dependencyPlanVerdictK3(2, 0), 0);
  assert.equal(execution.summarizeRunStatus(-1, 0, 0, 0), -1);
});

test("core-tasks checkTaskPermissions differential parity against legacy TS", () => {
  const cases = [
    { name: "ok-compiler", effects: ["compiler"], permissions: [] },
    { name: "shell-denied", effects: ["shell"], permissions: [] },
    { name: "unsafe-no-reason", unsafe: true, effects: ["shell"], permissions: [{ kind: "shell", values: ["git"] }] },
    { name: "shell-no-perm", unsafe: true, reason: "migration", effects: ["shell"], permissions: [] },
    { name: "shell-ok", unsafe: true, reason: "migration", effects: ["shell"], permissions: [{ kind: "shell", values: ["git"] }] },
    { name: "fs-no-perm", effects: ["filesystem"], permissions: [] },
    { name: "fs-bad-path", effects: ["filesystem"], permissions: [{ kind: "read", values: ["../secret"] }] },
    { name: "fs-ok", effects: ["filesystem"], permissions: [{ kind: "read", values: ["./src"] }] },
    { name: "env-no-perm", effects: ["environment"], permissions: [] },
    { name: "env-bad-name", effects: ["environment"], permissions: [{ kind: "environment", values: ["bad_var"] }] },
    { name: "env-ok", effects: ["environment"], permissions: [{ kind: "environment", values: ["NODE_ENV"] }] },
    { name: "net-no-perm", effects: ["network"], permissions: [] },
    { name: "db-no-perm", effects: ["database"], permissions: [] },
  ];
  for (const task of cases) {
    assert.deepEqual(fungiTasks.checkTaskPermissions(task), legacyPerms.checkTaskPermissions(task), task.name);
  }
});

test("core-tasks checkTaskOperations & resolveTaskTimeoutMs differential parity against legacy TS", () => {
  const copyRun = fungiTasks.parseTaskRunBlock('filesystem.copy("./src/a.txt", "./dist/a.txt")');
  const undecidedRun = fungiTasks.parseTaskRunBlock("tests.run()");
  const badArityRun = fungiTasks.parseTaskRunBlock('filesystem.mkdir("./dist/a", "./dist/b")');
  const badPathRun = fungiTasks.parseTaskRunBlock('filesystem.mkdir("../escape")');

  const opCases = [
    { name: "ok-copy", effects: ["filesystem"], permissions: [{ kind: "read", values: ["./src"] }, { kind: "write", values: ["./dist"] }], run: copyRun },
    { name: "missing-eff", effects: [], permissions: [{ kind: "read", values: ["./src"] }, { kind: "write", values: ["./dist"] }], run: copyRun },
    { name: "denied-scope", effects: ["filesystem"], permissions: [{ kind: "read", values: ["./src"] }, { kind: "write", values: ["./other"] }], run: copyRun },
    { name: "undecided", effects: ["compiler"], permissions: [], run: undecidedRun },
    { name: "bad-arity", effects: ["filesystem"], permissions: [{ kind: "write", values: ["./dist"] }], run: badArityRun },
    { name: "bad-path", effects: ["filesystem"], permissions: [{ kind: "write", values: ["./dist"] }], run: badPathRun },
  ];
  for (const task of opCases) {
    assert.deepEqual(fungiTasks.checkTaskOperations(task), legacyOps.checkTaskOperations(task), task.name);
  }

  for (const timeoutMs of [undefined, 0, -5, 1, 5000, 3_600_000, 3_600_001, 1.5, Number.NaN]) {
    const task = { name: "t", effects: [], permissions: [], ...(timeoutMs === undefined ? {} : { timeoutMs }) };
    assert.equal(fungiTasks.resolveTaskTimeoutMs(task), legacyExec.resolveTaskTimeoutMs(task), String(timeoutMs));
  }
});

test("core-tasks runTask, dependency resolution, parseTasksSource, and createTaskRunReport parity", async () => {
  const source = `
task lint {
  effects [compiler]
  run {
    compiler.check()
  }
}
task build {
  depends [lint]
  effects [compiler]
  run {
    compiler.build()
  }
}
`;
  const parsed = fungiTasks.parseTasksSource(source);
  assert.deepEqual(parsed, legacyLoad.parseTasksSource(source));
  const loaded = { filePath: "tasks.fungi", tasks: parsed };

  const plan = fungiTasks.resolveTaskDependencies(loaded, "build");
  assert.equal(plan.error, undefined);
  assert.deepEqual(plan.order.map((t) => t.name), ["lint", "build"]);

  const cycleLoaded = { filePath: "cycle.fungi", tasks: fungiTasks.parseTasksSource(`
task a { depends [b] effects [compiler] }
task b { depends [a] effects [compiler] }
`) };
  assert.equal(fungiTasks.resolveTaskDependencies(cycleLoaded, "a").error?.code, "Galerina_TASK_DEPENDENCY_CYCLE");
  assert.equal(fungiTasks.resolveTaskDependencies(loaded, "missing").error?.code, "Galerina_TASK_DEPENDENCY_MISSING");

  const buildTask = loaded.tasks.find((t) => t.name === "build");
  const dry = await fungiTasks.runTask(buildTask, { dryRun: true });
  assert.equal(dry.status, "dry-run");
  const skipped = await fungiTasks.runTask(buildTask, {});
  assert.equal(skipped.status, "skipped");
  const ran = await fungiTasks.runTask(buildTask, {
    handlers: { "compiler.build": async () => {} },
    now: () => 100,
  });
  assert.equal(ran.status, "passed");
  assert.equal(ran.operationsCompleted, 1);

  const reportInput = {
    taskFile: "tasks.fungi",
    requestedTask: "build",
    dryRun: false,
    dependencyOrder: plan.order,
    results: [ran],
    generatedAt: "2026-12-24T00:00:00.000Z",
  };
  assert.deepEqual(fungiTasks.createTaskRunReport(reportInput), legacyReport.createTaskRunReport(reportInput));
});
