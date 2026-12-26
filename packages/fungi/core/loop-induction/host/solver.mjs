// Untrusted generator for symbolic loop-induction certificates.
// Its output has no authority until host/index.mjs independently checks it.
const SCHEMA = "galerina.loop-induction.v1";

function tripsFor(distance, step) {
  if (distance <= 0) return 0;
  return Math.floor((distance - 1) / step) + 1;
}

export function solveLoopInduction(problem, binding) {
  const ascending = problem.direction === "ascending";
  const { initial, step, limit, length } = problem;
  const distance = ascending ? limit.max - initial.min : initial.max - limit.min;
  const trips = tripsFor(distance, step.min);
  let envelope;
  if (trips === 0) {
    envelope = { trips: 0, lowerIndex: 0, upperIndex: 0, terminalMin: initial.min, terminalMax: initial.max };
  } else if (ascending) {
    envelope = {
      trips,
      lowerIndex: initial.min,
      upperIndex: limit.max - 1,
      terminalMin: initial.min,
      terminalMax: Math.max(initial.max, limit.max - 1 + step.max),
    };
  } else {
    envelope = {
      trips,
      lowerIndex: limit.min + 1,
      upperIndex: initial.max,
      terminalMin: Math.min(initial.min, limit.min + 1 - step.max),
      terminalMax: initial.max,
    };
  }
  const base = { schema: SCHEMA, binding };
  const safe = trips <= problem.fuel && (trips === 0 || problem.accesses.every(offset =>
    envelope.lowerIndex + offset >= 0 && envelope.upperIndex + offset < length.min));
  if (safe) return { ...base, kind: "induction", envelope };

  const corners = range => range.min === range.max ? [range.min] : [range.min, range.max];
  for (const start of corners(initial)) {
    for (const stride of corners(step)) {
      for (const end of corners(limit)) {
        for (const size of corners(length)) {
          const span = ascending ? end - start : start - end;
          const count = tripsFor(span, stride);
          if (count === 0) continue;
          const witness = { ...base, kind: "counterexample", initial: start, step: stride, limit: end, length: size };
          if (count > problem.fuel) return { ...witness, endpoint: "fuel", access: -1 };
          const last = ascending ? start + (count - 1) * stride : start - (count - 1) * stride;
          for (let access = 0; access < problem.accesses.length; access++) {
            for (const [endpoint, index] of [["first", start], ["last", last]]) {
              const position = index + problem.accesses[access];
              if (position < 0 || position >= size) return { ...witness, endpoint, access };
            }
          }
        }
      }
    }
  }
  // The conservative envelope may be insufficient even when no corner fails.
  // The checker withholds this certificate as UNKNOWN.
  return { ...base, kind: "induction", envelope };
}
