// Bounded selection solver. Receives only the current problem from its supervisor.
import fs from "node:fs";
import { encodeSolverCheckpoint } from "./checkpoint.mjs";

process.once("message", message => {
  if (!message || message.type !== "start") {
    process.exitCode = 1;
    process.disconnect();
    return;
  }
  const { problem, runId, problemHash, checkpointFile } = message;
  const initial = Array.from({ length: problem.requiredCount }, (_, i) => i);
  const ordered = problem.costs.map((cost, index) => ({ cost, index }))
    .sort((a, b) => a.cost - b.cost || a.index - b.index)
    .slice(0, problem.requiredCount).map(item => item.index);
  const candidates = [initial];
  if (JSON.stringify(initial) !== JSON.stringify(ordered)) candidates.push(ordered);

  let sequence = 0;
  const next = () => {
    if (sequence >= candidates.length) {
      process.disconnect();
      return;
    }
    const solution = candidates[sequence++];
    const objective = solution.reduce((sum, index) => sum + problem.costs[index], 0);
    const pending = checkpointFile + ".pending";
    fs.writeFileSync(pending, encodeSolverCheckpoint({ runId, problemHash, sequence, solution, objective }), { flag: "wx" });
    fs.renameSync(pending, checkpointFile);
    process.once("message", ack => {
      if (!ack || ack.type !== "ack") {
        process.exitCode = 1;
        process.disconnect();
        return;
      }
      next();
    });
    process.send({ type: "checkpoint" });
  };
  next();
});
