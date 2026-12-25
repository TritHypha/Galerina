// structured-await.mjs — zero-legacy host adapter for Structured Await admission and deterministic reducer.

import { b, callByteValidator, isNonNegativeInt, isPositiveInt, isSafeI32, wasm } from "./_k3.mjs";

export const STRUCTURED_AWAIT_PLAN_VERSION = "galerina.runtime.await.v1";
export const MAX_STRUCTURED_AWAIT_TASKS = 1_024;

export const ERR_RUNTIME_AWAIT_PLAN_SHAPE = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_PLAN_SHAPE",
  safeMessage: "Structured Await plan shape is not the exact closed contract.",
});
export const ERR_RUNTIME_AWAIT_PLAN_VERSION = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_PLAN_VERSION",
  safeMessage: "Structured Await plan version is not admitted.",
});
export const ERR_RUNTIME_AWAIT_SCOPE_ID = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_SCOPE_ID",
  safeMessage: "Structured Await scope identifier is invalid.",
});
export const ERR_RUNTIME_AWAIT_TASKS = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TASKS",
  safeMessage: "Structured Await task collection is outside its finite bound.",
});
export const ERR_RUNTIME_AWAIT_TASK_ID = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TASK_ID",
  safeMessage: "Structured Await task identifier is invalid.",
});
export const ERR_RUNTIME_AWAIT_TASK_DUPLICATE = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TASK_DUPLICATE",
  safeMessage: "Structured Await task identifiers must be unique.",
});
export const ERR_RUNTIME_AWAIT_TIMEOUT = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TIMEOUT",
  safeMessage: "Structured Await timeout must be a positive safe integer.",
});
export const ERR_RUNTIME_AWAIT_CONCURRENCY = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_CONCURRENCY",
  safeMessage: "Structured Await concurrency must be finite and no greater than task count.",
});
export const ERR_RUNTIME_AWAIT_COMPLETION = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_COMPLETION",
  safeMessage: "Structured Await completion policy is not admitted.",
});
export const ERR_RUNTIME_AWAIT_STATE = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_STATE",
  safeMessage: "Structured Await state is not owned by this runtime instance.",
});
export const ERR_RUNTIME_AWAIT_EVENT = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_EVENT",
  safeMessage: "Structured Await event is malformed or contradictory.",
});
export const ERR_RUNTIME_AWAIT_TIME_REGRESSION = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TIME_REGRESSION",
  safeMessage: "Structured Await elapsed time must not move backwards.",
});
export const ERR_RUNTIME_AWAIT_UNKNOWN_TASK = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_UNKNOWN_TASK",
  safeMessage: "Structured Await event references a task outside the admitted scope.",
});
export const ERR_RUNTIME_AWAIT_TASK_STATE = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TASK_STATE",
  safeMessage: "Structured Await task event contradicts the current task state.",
});
export const ERR_RUNTIME_AWAIT_TERMINAL_STATE = Object.freeze({
  code: "ERR_RUNTIME_AWAIT_TERMINAL_STATE",
  safeMessage: "Structured Await terminal scope refuses further events.",
});

const isAwaitIdent = (value) => typeof value === "string" && callByteValidator(wasm.tokenValidators, "isAwaitIdentK3", value) === 1;
const ADMITTED_STATES = new WeakSet();

function refuse(error) {
  return { ok: false, error };
}

function refuseAdmission(error) {
  return { ok: false, error };
}

function exactDataValues(input, expectedKeys) {
  try {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.getPrototypeOf(input) !== Object.prototype
    ) {
      return undefined;
    }

    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Reflect.ownKeys(descriptors);
    if (
      keys.length !== expectedKeys.length ||
      keys.some((key) => typeof key !== "string" || !expectedKeys.includes(key))
    ) {
      return undefined;
    }

    const values = {};
    for (const key of expectedKeys) {
      const descriptor = descriptors[key];
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        descriptor.enumerable !== true
      ) {
        return undefined;
      }
      values[key] = descriptor.value;
    }
    return values;
  } catch {
    return undefined;
  }
}

function exactStringArray(input) {
  try {
    if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype) {
      return undefined;
    }
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const lengthDescriptor = descriptors.length;
    if (lengthDescriptor === undefined || !("value" in lengthDescriptor)) {
      return undefined;
    }
    const lengthValue = lengthDescriptor.value;
    if (
      typeof lengthValue !== "number" ||
      !Number.isSafeInteger(lengthValue) ||
      lengthValue < 1 ||
      lengthValue > MAX_STRUCTURED_AWAIT_TASKS
    ) {
      return undefined;
    }
    const length = lengthValue;
    const keys = Reflect.ownKeys(descriptors);
    if (keys.some((key) => typeof key !== "string")) return undefined;
    const expectedKeys = new Set(["length"]);
    const output = [];
    for (let index = 0; index < length; index += 1) {
      const key = String(index);
      expectedKeys.add(key);
      const descriptor = descriptors[key];
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        descriptor.enumerable !== true ||
        typeof descriptor.value !== "string"
      ) {
        return undefined;
      }
      output.push(descriptor.value);
    }
    if (keys.some((key) => !expectedKeys.has(key))) return undefined;
    return output;
  } catch {
    return undefined;
  }
}

function admitCompletion(input) {
  const first = exactDataValues(input, ["kind"]);
  if (first !== undefined && first.kind === "first_success") {
    return Object.freeze({ kind: "first_success" });
  }
  if (first !== undefined && first.kind === "first_result") {
    return Object.freeze({ kind: "first_result" });
  }

  const all = exactDataValues(input, ["kind", "onFailure"]);
  if (
    all !== undefined &&
    all.kind === "all" &&
    (all.onFailure === "cancel_remaining" || all.onFailure === "wait_for_all")
  ) {
    return Object.freeze({ kind: "all", onFailure: all.onFailure });
  }
  return undefined;
}

export function admitStructuredAwaitPlan(input) {
  const values = exactDataValues(input, [
    "version",
    "scopeId",
    "taskIds",
    "timeoutMs",
    "maxInFlight",
    "completion",
  ]);
  if (values === undefined) return refuseAdmission(ERR_RUNTIME_AWAIT_PLAN_SHAPE);
  if (values.version !== STRUCTURED_AWAIT_PLAN_VERSION) {
    return refuseAdmission(ERR_RUNTIME_AWAIT_PLAN_VERSION);
  }
  if (!isAwaitIdent(values.scopeId)) {
    return refuseAdmission(ERR_RUNTIME_AWAIT_SCOPE_ID);
  }

  const taskIds = exactStringArray(values.taskIds);
  if (taskIds === undefined) return refuseAdmission(ERR_RUNTIME_AWAIT_TASKS);
  if (taskIds.some((taskId) => !isAwaitIdent(taskId))) {
    return refuseAdmission(ERR_RUNTIME_AWAIT_TASK_ID);
  }
  if (new Set(taskIds).size !== taskIds.length) {
    return refuseAdmission(ERR_RUNTIME_AWAIT_TASK_DUPLICATE);
  }
  if (!isPositiveInt(values.timeoutMs)) {
    return refuseAdmission(ERR_RUNTIME_AWAIT_TIMEOUT);
  }
  if (
    !isPositiveInt(values.maxInFlight) ||
    values.maxInFlight > taskIds.length
  ) {
    return refuseAdmission(ERR_RUNTIME_AWAIT_CONCURRENCY);
  }

  const completion = admitCompletion(values.completion);
  if (completion === undefined) return refuseAdmission(ERR_RUNTIME_AWAIT_COMPLETION);

  const k3 = wasm.structuredAwait.awaitPlanAdmitVerdictK3(
    1,
    1,
    1,
    taskIds.length,
    1,
    1,
    values.maxInFlight,
    1,
  );
  if (k3 !== 1) return refuseAdmission(ERR_RUNTIME_AWAIT_PLAN_SHAPE);

  const plan = Object.freeze({
    version: STRUCTURED_AWAIT_PLAN_VERSION,
    scopeId: values.scopeId,
    taskIds: Object.freeze([...taskIds]),
    timeoutMs: values.timeoutMs,
    maxInFlight: values.maxInFlight,
    completion,
  });
  return { ok: true, plan };
}

function freezeState(input) {
  const tasks = Object.freeze(input.tasks.map((task) => Object.freeze({ ...task })));
  const state = Object.freeze({
    plan: input.plan,
    elapsedMs: input.elapsedMs,
    scopeStatus: input.scopeStatus,
    ...(input.terminalIntent === undefined
      ? {}
      : { terminalIntent: input.terminalIntent }),
    ...(input.terminalTaskId === undefined
      ? {}
      : { terminalTaskId: input.terminalTaskId }),
    tasks,
  });
  ADMITTED_STATES.add(state);
  return state;
}

function successfulStep(state, commands) {
  return Object.freeze({
    ok: true,
    state,
    commands: Object.freeze(commands.map((command) => Object.freeze({ ...command }))),
  });
}

function runningCount(tasks) {
  return tasks.filter((task) => task.status === "running").length;
}

function fillCapacity(tasks, maxInFlight) {
  const commands = [];
  let running = runningCount(tasks);
  for (let index = 0; index < tasks.length && running < maxInFlight; index += 1) {
    const task = tasks[index];
    if (task !== undefined && task.status === "pending") {
      tasks[index] = { taskId: task.taskId, status: "running" };
      commands.push({ kind: "start", taskId: task.taskId });
      running += 1;
    }
  }
  return commands;
}

function allTasksTerminal(tasks) {
  return tasks.every((task) => task.status !== "pending" && task.status !== "running");
}

function beginCancellation(state, tasks, elapsedMs, terminalIntent, terminalTaskId) {
  const commands = [];
  for (let index = 0; index < tasks.length; index += 1) {
    const task = tasks[index];
    if (task === undefined) continue;
    if (task.status === "pending") {
      tasks[index] = { taskId: task.taskId, status: "cancelled" };
    } else if (task.status === "running") {
      commands.push({ kind: "cancel", taskId: task.taskId });
    }
  }

  if (runningCount(tasks) === 0) {
    commands.push({
      kind: "terminal",
      outcome: terminalIntent,
      ...(terminalTaskId === undefined ? {} : { taskId: terminalTaskId }),
    });
    return successfulStep(freezeState({
      plan: state.plan,
      elapsedMs,
      scopeStatus: terminalIntent,
      terminalIntent,
      ...(terminalTaskId === undefined ? {} : { terminalTaskId }),
      tasks,
    }), commands);
  }

  return successfulStep(freezeState({
    plan: state.plan,
    elapsedMs,
    scopeStatus: "cancelling",
    terminalIntent,
    ...(terminalTaskId === undefined ? {} : { terminalTaskId }),
    tasks,
  }), commands);
}

export function startStructuredAwait(input) {
  const admission = admitStructuredAwaitPlan(input);
  if (!admission.ok) return { ok: false, error: admission.error };
  const tasks = admission.plan.taskIds.map((taskId) => ({
    taskId,
    status: "pending",
  }));
  const commands = fillCapacity(tasks, admission.plan.maxInFlight);
  return successfulStep(freezeState({
    plan: admission.plan,
    elapsedMs: 0,
    scopeStatus: "running",
    tasks,
  }), commands);
}

function admitEvent(input) {
  const simple = exactDataValues(input, ["kind", "elapsedMs"]);
  if (
    simple !== undefined &&
    (simple.kind === "tick" || simple.kind === "cancel") &&
    isNonNegativeInt(simple.elapsedMs)
  ) {
    return { kind: simple.kind, elapsedMs: simple.elapsedMs };
  }

  const task = exactDataValues(input, ["kind", "taskId", "elapsedMs"]);
  if (
    task !== undefined &&
    (task.kind === "task_succeeded" ||
      task.kind === "task_failed" ||
      task.kind === "task_cancelled") &&
    isAwaitIdent(task.taskId) &&
    isNonNegativeInt(task.elapsedMs)
  ) {
    return {
      kind: task.kind,
      taskId: task.taskId,
      elapsedMs: task.elapsedMs,
    };
  }
  return undefined;
}

function isTerminalScope(status) {
  return status === "succeeded" ||
    status === "failed" ||
    status === "timed_out" ||
    status === "cancelled";
}

function eventTaskStatus(kind) {
  if (kind === "task_succeeded") return "succeeded";
  if (kind === "task_failed") return "failed";
  return "cancelled";
}

function terminalStep(state, tasks, elapsedMs, outcome) {
  const terminalTaskId = state.terminalTaskId;
  return successfulStep(freezeState({
    plan: state.plan,
    elapsedMs,
    scopeStatus: outcome,
    terminalIntent: outcome,
    ...(terminalTaskId === undefined ? {} : { terminalTaskId }),
    tasks,
  }), [{
    kind: "terminal",
    outcome,
    ...(terminalTaskId === undefined ? {} : { taskId: terminalTaskId }),
  }]);
}

function handleRunningTaskEvent(state, tasks, taskIndex, event) {
  const task = tasks[taskIndex];
  if (task === undefined || task.status !== "running") {
    return refuse(ERR_RUNTIME_AWAIT_TASK_STATE);
  }
  const terminalStatus = eventTaskStatus(event.kind);
  tasks[taskIndex] = { taskId: task.taskId, status: terminalStatus };

  const completion = state.plan.completion;
  const completionKind = completion.kind === "all" ? 0 : completion.kind === "first_success" ? 1 : 2;
  const onFailure = completion.kind === "all" && completion.onFailure === "wait_for_all" ? 1 : 0;
  const statusCode = terminalStatus === "succeeded" ? 0 : terminalStatus === "failed" ? 1 : 2;

  const decision = wasm.lifecycle.awaitRunningTaskDecisionCode(
    BigInt(event.elapsedMs),
    BigInt(state.plan.timeoutMs),
    completionKind,
    onFailure,
    statusCode,
  );
  if (decision === 1) return beginCancellation(state, tasks, event.elapsedMs, "timed_out");
  if (decision === 2) return beginCancellation(state, tasks, event.elapsedMs, "succeeded", event.taskId);
  if (decision === 3) return beginCancellation(state, tasks, event.elapsedMs, "failed", event.taskId);
  if (decision === 4) return beginCancellation(state, tasks, event.elapsedMs, "failed");

  const commands = fillCapacity(tasks, state.plan.maxInFlight);
  if (!allTasksTerminal(tasks)) {
    return successfulStep(freezeState({
      plan: state.plan,
      elapsedMs: event.elapsedMs,
      scopeStatus: "running",
      tasks,
    }), commands);
  }

  const failed = tasks.some(
    (candidate) => candidate.status === "failed" || candidate.status === "cancelled",
  );
  const outcome = failed ? "failed" : "succeeded";
  commands.push({ kind: "terminal", outcome });
  return successfulStep(freezeState({
    plan: state.plan,
    elapsedMs: event.elapsedMs,
    scopeStatus: outcome,
    terminalIntent: outcome,
    tasks,
  }), commands);
}

function handleCancellingTaskEvent(state, tasks, taskIndex, event) {
  const task = tasks[taskIndex];
  if (task === undefined || task.status !== "running") {
    return refuse(ERR_RUNTIME_AWAIT_TASK_STATE);
  }
  tasks[taskIndex] = { taskId: task.taskId, status: eventTaskStatus(event.kind) };
  if (runningCount(tasks) > 0) {
    const terminalIntent = state.terminalIntent;
    if (terminalIntent === undefined) return refuse(ERR_RUNTIME_AWAIT_STATE);
    return successfulStep(freezeState({
      plan: state.plan,
      elapsedMs: event.elapsedMs,
      scopeStatus: "cancelling",
      terminalIntent,
      ...(state.terminalTaskId === undefined
        ? {}
        : { terminalTaskId: state.terminalTaskId }),
      tasks,
    }), []);
  }
  if (state.terminalIntent === undefined) return refuse(ERR_RUNTIME_AWAIT_STATE);
  return terminalStep(state, tasks, event.elapsedMs, state.terminalIntent);
}

export function advanceStructuredAwait(inputState, inputEvent) {
  if (
    typeof inputState !== "object" ||
    inputState === null ||
    !ADMITTED_STATES.has(inputState)
  ) {
    return refuse(ERR_RUNTIME_AWAIT_STATE);
  }
  const state = inputState;
  const event = admitEvent(inputEvent);
  if (event === undefined) return refuse(ERR_RUNTIME_AWAIT_EVENT);
  if (event.elapsedMs < state.elapsedMs) {
    return refuse(ERR_RUNTIME_AWAIT_TIME_REGRESSION);
  }
  if (isTerminalScope(state.scopeStatus)) {
    return refuse(ERR_RUNTIME_AWAIT_TERMINAL_STATE);
  }

  const tasks = state.tasks.map((task) => ({ ...task }));
  if (event.kind === "tick") {
    if (state.scopeStatus === "running" && event.elapsedMs >= state.plan.timeoutMs) {
      return beginCancellation(state, tasks, event.elapsedMs, "timed_out");
    }
    return successfulStep(freezeState({
      plan: state.plan,
      elapsedMs: event.elapsedMs,
      scopeStatus: state.scopeStatus,
      ...(state.terminalIntent === undefined
        ? {}
        : { terminalIntent: state.terminalIntent }),
      ...(state.terminalTaskId === undefined
        ? {}
        : { terminalTaskId: state.terminalTaskId }),
      tasks,
    }), []);
  }
  if (event.kind === "cancel") {
    if (state.scopeStatus !== "running") return refuse(ERR_RUNTIME_AWAIT_EVENT);
    const intentCode = wasm.lifecycle.awaitCancelIntentCode(BigInt(event.elapsedMs), BigInt(state.plan.timeoutMs));
    const intent = intentCode === 1 ? "timed_out" : "cancelled";
    return beginCancellation(state, tasks, event.elapsedMs, intent);
  }

  const taskIndex = tasks.findIndex((task) => task.taskId === event.taskId);
  if (taskIndex < 0) return refuse(ERR_RUNTIME_AWAIT_UNKNOWN_TASK);
  if (state.scopeStatus === "cancelling") {
    return handleCancellingTaskEvent(state, tasks, taskIndex, event);
  }
  return handleRunningTaskEvent(state, tasks, taskIndex, event);
}
