// Canonical checkpoint framing. The digest detects damage; it does not authenticate the worker.
import { createHash } from "node:crypto";

export const CHECKPOINT_LIMIT = 16384;
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

export function encodeSolverCheckpoint(record) {
  const body = JSON.stringify({
    runId: record.runId,
    problemHash: record.problemHash,
    sequence: record.sequence,
    solution: record.solution,
    objective: record.objective,
  });
  return Buffer.from("GALERINA-SOLVER-CHECKPOINT-1\n" + body + "\nEND " + sha256(body) + "\n", "utf8");
}
