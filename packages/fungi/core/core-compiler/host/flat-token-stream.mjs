// flat-token-stream.mjs - Compact Int32Array flat token stream for @galerina/core-compiler-fungi.
// Stride-4 layout: [kindId0, start0, end0, hash0, kindId1, start1, end1, hash1, ...]

export const TOKEN_STRIDE = 4; // 4 Int32 per token: kindId, start, end, hash

export function tokenStreamKind(ts, i) {
  return ts.data[i * TOKEN_STRIDE + 0] ?? 0;
}

export function tokenStreamStart(ts, i) {
  return ts.data[i * TOKEN_STRIDE + 1] ?? 0;
}

export function tokenStreamEnd(ts, i) {
  return ts.data[i * TOKEN_STRIDE + 2] ?? 0;
}

export function tokenStreamValue(ts, i) {
  return ts.source.slice(
    ts.data[i * TOKEN_STRIDE + 1],
    ts.data[i * TOKEN_STRIDE + 2],
  );
}

/** Convert a Token[] array to a compact FlatTokenStream. */
export function toFlatTokenStream(tokens, source) {
  const data = new Int32Array(tokens.length * TOKEN_STRIDE);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === undefined) continue;
    data[i * TOKEN_STRIDE + 0] = t.kindId ?? 0;
    data[i * TOKEN_STRIDE + 1] = t.start;
    data[i * TOKEN_STRIDE + 2] = t.end;
    data[i * TOKEN_STRIDE + 3] = 0; // hash - future use
  }
  return { data, count: tokens.length, source };
}
