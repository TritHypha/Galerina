import { reference } from './cpu.mjs';
import { runPassiveSlice } from '../compute-pacing/passive-supervisor.mjs';

// Jobs are already validated and owned by the tensor host. Split by complete
// rows so reductions and floating-point accumulation order remain unchanged.
export function* referenceTiles(job) {
  const { op, m, n, k, a, b } = job;
  const rows = op === 'matmul' ? Math.max(1, Math.floor(32768 / (n * k)))
    : Math.max(1, Math.floor(4096 / n));
  for (let row = 0; row < m; row += rows) {
    const size = Math.min(rows, m - row);
    const stride = op === 'matmul' ? k : n;
    const part = {
      ...job, m: size,
      a: a.subarray(row * stride, (row + size) * stride),
      b: op === 'add' ? b.subarray(row * n, (row + size) * n) : b,
    };
    yield { part, offset: op === 'reduce' ? row : row * n };
  }
}

export async function referencePassive(job) {
  const output = job.dtype === 'f16' ? new Float32Array(job.count) : new Int32Array(job.count);
  for (const { part, offset } of referenceTiles(job)) {
    const result = await runPassiveSlice('cpu', signal => {
      if (signal.aborted) throw Error('passive slice cancelled');
      return reference(part);
    });
    output.set(result, offset);
  }
  return output;
}
