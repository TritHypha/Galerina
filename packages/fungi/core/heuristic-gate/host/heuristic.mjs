// Untrusted default heuristic. Its output is never released without verification.
import { createHash } from "node:crypto";

/** Create a checksummed output bundle. The checksum is not proof of correctness. */
export function createHeuristicBundle(challenge, output) {
  const bundle = {
    schema: "galerina.heuristic-gate.v1",
    binding: challenge.binding,
    nonce: challenge.nonce,
    backend: challenge.backend,
    output: [...output],
  };
  const checksum = createHash("sha256").update(JSON.stringify([
    bundle.schema, bundle.binding, bundle.nonce, bundle.backend, bundle.output,
  ])).digest("hex");
  return { ...bundle, checksum };
}

/** Deterministic reference implementation for the supported operations. */
export function referenceHeuristic(problem, challenge) {
  let output;
  if (problem.operation === "sort") {
    output = problem.values.map((_, i) => i);
    output.sort((a, b) => problem.values[a] - problem.values[b] || a - b);
  } else if (problem.operation === "minimum") {
    let best = 0;
    for (let i = 1; i < problem.values.length; i++) {
      if (problem.values[i] < problem.values[best]) best = i;
    }
    output = [best];
  } else if (problem.operation === "matmul") {
    output = [];
    for (let i = 0; i < problem.rows; i++) {
      for (let j = 0; j < problem.columns; j++) {
        let sum = 0;
        for (let k = 0; k < problem.inner; k++) {
          sum += problem.left[i * problem.inner + k] * problem.right[k * problem.columns + j];
        }
        output.push(sum);
      }
    }
  } else {
    return undefined;
  }
  return createHeuristicBundle(challenge, output);
}
