import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

let admission = "allow";
let spawnCount = 0;
let sessionCount = 0;
let child;

class FakeChild extends EventEmitter {
  stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
  stderr = Object.assign(new EventEmitter(), { setEncoding() {} });
  exitCode = null;
  signalCode = null;
  killed = false;
  closed = false;

  kill() {
    this.killed = true;
    this.signalCode = "SIGTERM";
    queueMicrotask(() => {
      this.closed = true;
      this.emit("close", null);
    });
    return true;
  }
}

mock.module("node:child_process", {
  namedExports: {
    spawn() {
      spawnCount++;
      child = new FakeChild();
      queueMicrotask(() => {
        if (admission === "allow" && child.signalCode === null) {
          child.exitCode = 0;
          child.closed = true;
          child.emit("close", 0);
        }
      });
      return child;
    },
  },
});

mock.module(new URL("../../../packages/fungi/core/compute-pacing/passive-supervisor.mjs", import.meta.url), {
  namedExports: {
    async runPassiveSession(kind, operation) {
      assert.equal(kind, "cpu");
      sessionCount++;
      if (admission === "deny") throw Error("passive session withheld");
      const controller = new AbortController();
      const pending = operation(controller.signal);
      if (admission === "cancel") {
        await new Promise(resolve => setImmediate(resolve));
        controller.abort();
      }
      await pending;
      if (controller.signal.aborted) throw Error("passive session cancelled");
      return { code: 0, stdout: "ran", stderr: "" };
    },
  },
});

const { createCoreCommandRunner } = await import("../dist/core-command.js");
const runner = createCoreCommandRunner("run");

test("every compiler child command is withheld when CPU admission is unavailable", async () => {
  admission = "deny";
  spawnCount = 0;
  for (const command of ["check", "build", "run", "serve", "reports", "security:check", "routes"]) {
    const result = await createCoreCommandRunner(command)({ args: [], cwd: process.cwd() });
    assert.equal(result.ok, false, command);
    assert.equal(result.code, 2, command);
  }
  assert.equal(spawnCount, 0);
});

test("every compiler child command starts only inside an admitted CPU session", async () => {
  admission = "allow";
  spawnCount = 0;
  sessionCount = 0;
  for (const command of ["check", "build", "run", "serve", "reports", "security:check", "routes"]) {
    const result = await createCoreCommandRunner(command)({ args: [], cwd: process.cwd() });
    assert.equal(result.ok, true, command);
  }
  assert.equal(spawnCount, 7);
  assert.equal(sessionCount, 7);
});

test("passive refusal prevents the developer CLI from spawning its compiler", async () => {
  admission = "deny";
  spawnCount = 0;
  const result = await runner({ args: [], cwd: process.cwd() });
  assert.equal(result.ok, false);
  assert.equal(result.code, 2);
  assert.equal(spawnCount, 0);
});

test("passive cancellation kills and waits for the compiler child", async () => {
  admission = "cancel";
  spawnCount = 0;
  const result = await runner({ args: [], cwd: process.cwd() });
  assert.equal(result.ok, false);
  assert.equal(result.code, 2);
  assert.equal(spawnCount, 1);
  assert.equal(child.killed, true);
  assert.equal(child.closed, true);
});
