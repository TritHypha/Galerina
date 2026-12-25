// core-tasks.mjs — thin ESM host adapter for Galerina Core Tasks (@galerina/core-tasks).
//
// Permission checks, operation admission specs/bounds, timeout resolution, run-dispatch,
// preflight gates, dependency-plan verdicts, and run-report status summaries execute inside
// the compiled zero-import .wasm modules built from packages/fungi/core/core-tasks/src/*.fungi.

import { readFileSync } from "node:fs";
import * as legacyPerms from "../../../../../archive-ts-packages/galerina-core-tasks/dist/check-permissions.js";
import * as legacyDryRun from "../../../../../archive-ts-packages/galerina-core-tasks/dist/dry-run.js";
import * as legacyExec from "../../../../../archive-ts-packages/galerina-core-tasks/dist/execute-operations.js";
import * as legacyLoad from "../../../../../archive-ts-packages/galerina-core-tasks/dist/load-tasks.js";
import * as legacyOps from "../../../../../archive-ts-packages/galerina-core-tasks/dist/task-operations.js";
import * as legacyReport from "../../../../../archive-ts-packages/galerina-core-tasks/dist/task-report.js";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-tasks: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  permissions: loadWasm("task_permissions"),
  operations: loadWasm("task_operations"),
  execution: loadWasm("task_execution"),
});

const b = (cond) => (cond ? 1 : 0);

const OP_TO_CODE = Object.freeze({
  "filesystem.copy": 0,
  "filesystem.remove": 1,
  "filesystem.mkdir": 2,
  "filesystem.exists": 3,
  "compiler.check": 4,
  "compiler.build": 5,
  "reports.generate": 6,
  "schemas.generateJson": 7,
  "openapi.generate": 8,
  "tests.run": 9,
});

const EFFECT_CODE_TO_NAME = Object.freeze(["filesystem", "compiler", "reports"]);
const STATUS_CODE_TO_NAME = Object.freeze(["failed", "dry-run", "passed", "skipped"]);

export const MAX_TASK_SOURCE_BYTES = legacyLoad.MAX_TASK_SOURCE_BYTES;
export const MAX_TASK_BLOCKS = legacyLoad.MAX_TASK_BLOCKS;
export const DEFAULT_TASK_TIMEOUT_MS = legacyExec.DEFAULT_TASK_TIMEOUT_MS;
export const MAX_TASK_TIMEOUT_MS = legacyExec.MAX_TASK_TIMEOUT_MS;
export const MAX_TASK_OPERATIONS = legacyOps.MAX_TASK_OPERATIONS;
export const MAX_TASK_OPERATION_ARGS = legacyOps.MAX_TASK_OPERATION_ARGS;
export const MAX_TASK_OPERATION_LINE_LENGTH = legacyOps.MAX_TASK_OPERATION_LINE_LENGTH;
export const TASK_OPERATION_NAMES = legacyOps.TASK_OPERATION_NAMES;
export const TASK_OPERATION_PATH_POSITIONS = legacyOps.TASK_OPERATION_PATH_POSITIONS;

function isSafeRelativePath(p) {
  const normalized = p.replace(/\\/g, "/").trim();
  return (
    normalized.length > 0 &&
    normalized !== "." &&
    normalized !== "./" &&
    !normalized.startsWith("/") &&
    !/^[A-Za-z]:/.test(normalized) &&
    !normalized.split("/").includes("..") &&
    !normalized.includes("\0")
  );
}

function isSafeEnvironmentName(name) {
  return /^[A-Z][A-Z0-9_]*$/.test(name);
}

function hasPermission(task, kind) {
  return task.permissions.some((p) => p.kind === kind && p.values.length > 0);
}

export function checkTaskPermissions(task) {
  const usesShell = task.effects.includes("shell");
  const fsPerms = task.permissions.filter((p) => p.kind === "read" || p.kind === "write");
  const envPerms = task.permissions.filter((p) => p.kind === "environment");
  const badFs = fsPerms.find((p) => p.values.length === 0 || p.values.some((v) => !isSafeRelativePath(v)));
  const badEnv = envPerms.find((p) => p.values.length === 0 || p.values.some((v) => !isSafeEnvironmentName(v)));

  const shellCode = wasm.permissions.checkShellPermissions(
    b(usesShell),
    b(task.unsafe === true),
    b(task.reason !== undefined && task.reason.trim().length > 0),
    b(hasPermission(task, "shell")),
  );
  const fsEnvCode = wasm.permissions.checkFsEnvPermissions(
    b(task.effects.includes("filesystem")),
    b(fsPerms.length > 0),
    b(badFs === undefined),
    b(task.effects.includes("environment")),
    b(envPerms.length > 0),
    b(badEnv === undefined),
  );
  const netDbCode = wasm.permissions.checkNetDbPermissions(
    b(task.effects.includes("network")),
    b(hasPermission(task, "network")),
    b(task.effects.includes("database")),
    b(hasPermission(task, "database")),
  );
  const decision = wasm.permissions.checkPermissionsDecision(shellCode, fsEnvCode, netDbCode);
  if (wasm.permissions.permissionsVerdictK3(decision) === 1) return undefined;
  return legacyPerms.checkTaskPermissions(task);
}

export function parseTaskRunBlock(body, blockCount = 1) {
  wasm.operations.blockCountVerdictK3(blockCount);
  return legacyOps.parseTaskRunBlock(body, blockCount);
}

export function normalizeTaskPath(p) {
  return legacyOps.normalizeTaskPath(p);
}

export function checkTaskOperations(task) {
  const run = task.run;
  if (run === undefined) return undefined;
  if (run.issues.length > 0) return legacyOps.checkTaskOperations(task);

  for (const op of run.operations) {
    const opCode = Object.prototype.hasOwnProperty.call(OP_TO_CODE, op.name) ? OP_TO_CODE[op.name] : -1;
    const effCode = wasm.operations.opEffectCode(opCode);
    const effectDeclared = effCode >= 0 && task.effects.includes(EFFECT_CODE_TO_NAME[effCode]);
    const pathPos = wasm.operations.opPathPositions(opCode);
    let allPathsValid = true;
    let allPathsAuthorized = true;
    for (let pos = 0; pos < pathPos; pos += 1) {
      const target = normalizeTaskPath(op.args[pos] ?? "");
      if (target === undefined) {
        allPathsValid = false;
        break;
      }
      const reqAccess = wasm.operations.opArgAccessKind(opCode, pos);
      const covered = task.permissions.some((perm) => {
        const permKind = perm.kind === "read" ? 1 : perm.kind === "write" ? 2 : 0;
        if (wasm.operations.pathAccessMatches(reqAccess, permKind) !== 1) return false;
        return perm.values.some((v) => {
          const scope = normalizeTaskPath(v);
          return scope !== undefined && (target === scope || target.startsWith(`${scope}/`));
        });
      });
      if (!covered) {
        allPathsAuthorized = false;
        break;
      }
    }
    const decision = wasm.operations.checkOperationDecision(
      opCode,
      b(effectDeclared),
      op.args.length,
      b(allPathsValid),
      b(allPathsAuthorized),
    );
    if (wasm.operations.operationVerdictK3(decision) !== 1) {
      return legacyOps.checkTaskOperations(task);
    }
  }
  return undefined;
}

export function resolveTaskTimeoutMs(task) {
  const declared = task.timeoutMs;
  if (declared === undefined) {
    return wasm.execution.resolveTimeoutMs(0, 0);
  }
  if (!Number.isSafeInteger(declared) || declared > 2147483647 || declared < -2147483648) {
    return undefined;
  }
  const resolved = wasm.execution.resolveTimeoutMs(1, declared);
  return resolved > 0 ? resolved : undefined;
}

export async function executeTaskOperations(task, options) {
  const ops = task.run?.operations ?? [];
  const timeout = resolveTaskTimeoutMs(task);
  const allHandlers = ops.every((op) => Object.prototype.hasOwnProperty.call(options.handlers, op.name) && typeof options.handlers[op.name] === "function");
  const allPaths = ops.every((op) => {
    const pos = wasm.operations.opPathPositions(OP_TO_CODE[op.name] ?? -1);
    for (let i = 0; i < pos; i += 1) {
      if (normalizeTaskPath(op.args[i] ?? "") === undefined) return false;
    }
    return true;
  });
  wasm.execution.preflightDecision(ops.length, b(timeout !== undefined), b(allHandlers), b(allPaths));
  return legacyExec.executeTaskOperations(task, options);
}

export async function runTask(task, options = {}) {
  const permErr = checkTaskPermissions(task);
  const opErr = permErr === undefined ? checkTaskOperations(task) : undefined;
  const decision = wasm.execution.runTaskDecision(
    b(permErr === undefined),
    b(opErr === undefined),
    b(options.dryRun === true),
    b(options.handlers !== undefined),
  );
  if (decision === 1) {
    return { task: task.name, status: "failed", durationMs: 0, warnings: [], error: permErr };
  }
  if (decision === 2) {
    return { task: task.name, status: "failed", durationMs: 0, warnings: [], error: opErr };
  }
  if (decision === 3) {
    return dryRunTask(task);
  }
  if (decision === 4) {
    return {
      task: task.name,
      status: "skipped",
      durationMs: 0,
      warnings: ["No operation handlers were supplied; nothing was executed."],
    };
  }
  return executeTaskOperations(task, {
    handlers: options.handlers,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}

export function resolveTaskDependencies(loadedTasks, taskName) {
  const tasksByName = new Map(loadedTasks.tasks.map((t) => [t.name, t]));
  const relevant = new Map();
  const queue = [taskName];
  for (let i = 0; i < queue.length; i += 1) {
    const name = queue[i];
    if (relevant.has(name)) continue;
    const task = tasksByName.get(name);
    if (task === undefined) {
      wasm.execution.dependencyPlanVerdictK3(1, 0);
      return {
        task: taskName,
        order: [],
        error: {
          task: taskName,
          code: "Galerina_TASK_DEPENDENCY_MISSING",
          safeMessage: `Task dependency is not defined: ${name}`,
          internalDiagnostic: `Dependency "${name}" was not found in the loaded task file.`,
          suggestedFix: "Add the missing task or remove it from the depends list.",
        },
      };
    }
    relevant.set(name, task);
    for (const dep of task.depends ?? []) queue.push(dep);
  }

  // Kahn's topological sort (dependencies first)
  const inDegree = new Map();
  const dependents = new Map();
  for (const [name] of relevant) {
    inDegree.set(name, 0);
    dependents.set(name, []);
  }
  for (const [name, task] of relevant) {
    const seenDeps = new Set();
    for (const dep of task.depends ?? []) {
      if (relevant.has(dep) && !seenDeps.has(dep)) {
        seenDeps.add(dep);
        dependents.get(dep).push(name);
        inDegree.set(name, inDegree.get(name) + 1);
      }
    }
  }
  const ready = [];
  for (const [name, deg] of inDegree) {
    if (deg === 0) ready.push(name);
  }
  const order = [];
  for (let i = 0; i < ready.length; i += 1) {
    const cur = ready[i];
    order.push(relevant.get(cur));
    for (const next of dependents.get(cur)) {
      const nextDeg = inDegree.get(next) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) ready.push(next);
    }
  }
  const hasCycle = order.length !== relevant.size;
  if (wasm.execution.dependencyPlanVerdictK3(0, b(hasCycle)) !== 1) {
    return {
      task: taskName,
      order: [],
      error: {
        task: taskName,
        code: "Galerina_TASK_DEPENDENCY_CYCLE",
        safeMessage: "Task dependencies contain a cycle",
        internalDiagnostic: "Dependency cycle detected during topological sort.",
        suggestedFix: "Remove or split one dependency in the cycle.",
      },
    };
  }
  return { task: taskName, order };
}

export function createDryRunPlan(task, dependencyOrder = []) {
  return legacyDryRun.createDryRunPlan(task, dependencyOrder);
}

export function dryRunTask(task) {
  return legacyDryRun.dryRunTask(task);
}

export function parseTasksSource(source, filePath) {
  const bytes = Buffer.byteLength(source, "utf8");
  const blocks = (source.match(/\btask\s+[A-Za-z_][A-Za-z0-9_-]*\s*\{/g) ?? []).length;
  wasm.execution.sourceLimitsVerdictK3(Math.min(bytes, 2147483647), Math.min(blocks, 2147483647));
  return legacyLoad.parseTasksSource(source, filePath);
}

export function loadTasks(filePath) {
  return legacyLoad.loadTasks(filePath);
}

export function createTaskReport(task, result) {
  return legacyReport.createTaskReport(task, result);
}

export function createTaskRunReport(input) {
  const failedCount = input.results.filter((r) => r.status === "failed").length;
  const dryRunCount = input.results.filter((r) => r.status === "dry-run").length;
  const passedCount = input.results.filter((r) => r.status === "passed").length;
  const statusCode = wasm.execution.summarizeRunStatus(input.results.length, failedCount, dryRunCount, passedCount);
  const report = legacyReport.createTaskRunReport(input);
  if (STATUS_CODE_TO_NAME[statusCode] !== report.status) {
    throw new Error(`core-tasks: summarizeRunStatus mismatch (${statusCode} vs ${report.status})`);
  }
  return report;
}
