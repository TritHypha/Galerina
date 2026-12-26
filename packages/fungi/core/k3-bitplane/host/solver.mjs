// Untrusted generator for two-bitplane K3 lowering certificates.
// The host checks every proposal with the independent .fungi policy.
export function solveK3Bitplane(problem, binding) {
  const length = problem.inputs[0].length;
  const vectors = problem.inputs.map(input => input.map(v => v === -128 ? 0 : v));
  for (const node of problem.nodes) {
    const left = vectors[node.op === "negate" ? node.value : node.left];
    if (node.op === "negate") {
      vectors.push(left.map(v => v === 0 ? 0 : -v));
    } else {
      const right = vectors[node.right];
      vectors.push(left.map((v, i) => node.op === "meet" ? Math.min(v, right[i]) : Math.max(v, right[i])));
    }
  }
  const planeBytes = length <= 128 ? 16 : 32;
  const totalBytes = vectors.length * 2 * planeBytes;
  const packed = problem.purity === 1 && problem.effectCount === 0 && problem.uniform === 1 &&
    problem.bounded === 1 && problem.simd === 1 && totalBytes <= problem.byteBudget;
  const values = [...vectors[problem.result]];
  const wire = values.map(v => v === 0 ? -128 : v);
  const lowered = problem.nodes.map(n => ({ ...n }));
  if (!packed) {
    return {
      schema: "galerina.k3-bitplane.v1", binding, mode: "scalar", tag: "scalar",
      layout: { alignment: 0, planeBytes: 0, totalBytes: 0, columns: [] },
      buffer: [], lowered, result: problem.result, values, wire,
    };
  }
  const columns = vectors.map((_, i) => ({ positive: i * 2 * planeBytes, negative: (i * 2 + 1) * planeBytes }));
  const buffer = Array(totalBytes).fill(0);
  vectors.forEach((vector, i) => {
    vector.forEach((v, lane) => {
      const byte = Math.floor(lane / 8);
      const bit = 1 << (lane % 8);
      if (v === 1) buffer[columns[i].positive + byte] |= bit;
      if (v === -1) buffer[columns[i].negative + byte] |= bit;
    });
  });
  return {
    schema: "galerina.k3-bitplane.v1", binding, mode: "bitplane", tag: "lockstep-pure",
    layout: { alignment: 16, planeBytes, totalBytes, columns },
    buffer, lowered, result: problem.result, values, wire,
  };
}
