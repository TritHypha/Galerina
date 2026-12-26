// Untrusted generator for flat SoA scratch pool certificates.
// The host checks every proposal with the independent .fungi policy.
export function solveSoaScratch(problem, binding) {
  const pools = Array.from({ length: problem.workers }, () => ({ highWater: 0, generation: 0, live: [] }));
  const layouts = problem.leases.map(lease => {
    const pool = pools[lease.worker];
    pool.live = pool.live.filter(l => l.end > lease.begin);
    const stride = Math.ceil(lease.rows / 4) * 4;
    const length = stride * lease.columns.length;
    let offset = pool.highWater;
    if (lease.reuse === 1) {
      offset = 0;
      while (offset + length <= problem.capacity &&
        pool.live.some(l => offset < l.offset + l.length && l.offset < offset + length)) {
        offset += 4;
      }
    }
    pool.generation++;
    pool.highWater = Math.max(pool.highWater, offset + length);
    pool.live.push({ offset, length, end: lease.end });
    return {
      mode: lease.reuse === 1 ? "reuse" : "fresh",
      worker: lease.worker,
      generation: pool.generation,
      offset,
      stride,
      length,
    };
  });
  const addresses = problem.operations.map(o => {
    const l = layouts[o.lease];
    return l.offset + o.column * l.stride + o.row;
  });
  return { schema: "galerina.soa-scratch.v1", binding, layouts, addresses };
}
