// Live worker fixture. Problem shape selects the interruption scenario.
import fs from "node:fs";
import { encodeSolverCheckpoint } from "../host/checkpoint.mjs";

process.on("message", message => {
  if (message.type === "ack") {
    if (globalThis.solverFixtureComplete) process.disconnect();
    return;
  }
  if (message.type !== "start") process.exit(2);
  const count = message.problem.costs.length;
  const make = (sequence, solution = [1, 3], objective = 3) => encodeSolverCheckpoint({
    runId: message.runId, problemHash: message.problemHash, sequence, solution, objective,
  });
  const frame = make(1);
  if (count === 5) {
    fs.writeFileSync(message.checkpointFile, frame.subarray(0, frame.length - 5));
  } else {
    fs.writeFileSync(message.checkpointFile, frame);
  }
  process.send({ type: "checkpoint" });
  if (count === 6) {
    globalThis.solverFixtureComplete = true;
    return;
  }
  fs.writeFileSync(message.checkpointFile + ".pending", make(2).subarray(0, 20));
  setInterval(() => {}, 1000);
});
