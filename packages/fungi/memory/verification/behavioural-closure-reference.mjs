// Independent reference expectations for the local M01-M20 lifecycle contract.
// These are verification oracles only. They do not grant authority.
const MIN = -2147483648;
const MAX = 2147483647;
const truth = value => value ? 1 : -1;

function evidenced(fn) {
  return (...args) => args[args.length - 1] === 1 ? fn(...args.slice(0, -1)) : 0;
}
function same(a, b) {
  if (a < 1 || b < 1) return 0;
  return truth(a === b);
}
function zero(a) {
  if (a < 0) return 0;
  return truth(a === 0);
}
function flag(a, allowed) {
  if (a !== 0 && a !== 1) return 0;
  return truth(a === allowed);
}
function identity(a, b, e) {
  if (a <= 0 || b <= 0) return -1;
  if (e !== 1) return 0;
  return truth(a === b);
}
function bounded(a, limit, e) {
  if (e !== 1 || a < 0 || limit < 0) return 0;
  return truth(BigInt(a) <= BigInt(limit));
}

export const LIFECYCLE_REFERENCE = Object.freeze([
  ["Cleanup", [1, 0, 1], evidenced(a => flag(a, 1))],
  ["Ownership", [1, 0, 1, 2, 5, 6], evidenced(a => {
    if (a === 1) return 1;
    return [2, 3, 4, 5].includes(a) ? -1 : 0;
  })],
  ["Generation", [1, 0, 1, 2147483645, 2147483646, MAX], evidenced(a => {
    if (a < 1) return 0;
    return truth(BigInt(a) + 1n <= 2147483646n);
  })],
  ["WipeOrder", [1, 0, 1, 2, 3], evidenced((a, b) => a < 0 || b < 0 ? 0 : truth(a < b))],
  ["Custody", [1, 0, 1, 2, 4], evidenced((tracked, size, limit) => {
    if (size <= 0 || limit <= 0 || (tracked !== 0 && tracked !== 1)) return 0;
    return truth(tracked === 1 && size <= limit);
  })],
  ["Stale", [1, 0, 1, 2], evidenced(same)],
  ["Stuck", [1, 0, 1, -1, MAX], evidenced(zero)],
  ["Retention", [1, 0, 1, 2], evidenced((a, b, c, d) => {
    if (a < 0 || b < 0 || c < 1 || d < 1) return 0;
    return truth(a <= c && b <= d);
  })],
  ["Lease", [1, 0, 1, -1, MAX], evidenced(zero)],
  ["Expiry", [1, 0, 1, 2, MAX], evidenced((a, b) => a < 0 || b < 0 ? 0 : truth(a < b))],
  ["Cancel", [1, 0, 1, 2], (a, b) => {
    if (![0, 1].includes(a) || ![0, 1].includes(b)) return 0;
    return truth(a + b === 0);
  }],
  ["Restart", [1, 0, 1, -1, 2, -128], a => a === 1 ? 1 : a === -1 ? -1 : 0],
  ["Reset", [1, 0, 1, 2, -1], evidenced(a => flag(a, 0))],
  ["Erase", [1, 0, 1, 2, -1], evidenced(a => flag(a, 1))],
  ["Alias", [1, 0, 1, 2, -1], evidenced(a => flag(a, 0))],
  ["Epoch", [1, 0, 1, 2], identity],
  ["Allocation", [1, 0, 1, 2], identity],
  ["Consumed", [1, 0, 1, 2], bounded],
  ["Quarantine", [1, 0, 1, 2], bounded],
  ["Complete", [1, 0, 1, -1, 2, -128], a => a === 1 ? 1 : 0],
].map(([name, values, expect], index) => {
  const arity = expect.length;
  return Object.freeze({
    id: index + 1,
    code: "M" + String(index + 1).padStart(2, "0"),
    name: "k3LifeM" + String(index + 1).padStart(2, "0") + name,
    arity,
    values: Object.freeze([...new Set([...values.slice(1), MIN])]),
    expect,
  });
}));

// Function.length is not reliable for rest parameters; arities are explicit.
export const LIFECYCLE_ARITIES = Object.freeze([2, 2, 2, 3, 4, 3, 2, 5, 2, 3, 2, 1, 2, 2, 2, 3, 3, 3, 3, 1]);

export function lifecycleVectors(index) {
  const spec = LIFECYCLE_REFERENCE[index];
  const arity = LIFECYCLE_ARITIES[index];
  let rows = [[]];
  for (let i = 0; i < arity; i++) {
    const next = [];
    for (const row of rows) for (const value of spec.values) next.push([...row, value]);
    rows = next;
  }
  return rows;
}

export function referenceWidth(value, source, destination, evidence = 1) {
  if (evidence !== 1) return 0;
  for (const width of [source, destination]) {
    if (![8, 16, 32].includes(width)) return 0;
    const half = 2n ** BigInt(width - 1);
    if (BigInt(value) < -half || BigInt(value) >= half) return -1;
  }
  return 1;
}

export const WIDTH_VALUES = Object.freeze([
  MIN, MIN + 1, -32769, -32768, -32767, -129, -128, -127, -1, 0, 1,
  126, 127, 128, 32766, 32767, 32768, MAX - 1, MAX,
]);
export const WIDTHS = Object.freeze([8, 16, 32, 0, 24, 64]);

export function referenceTrit(byte) {
  if (byte === 0x01) return {canonical: 1, value: 1};
  if (byte === 0x80) return {canonical: 1, value: 0};
  if (byte === 0xff) return {canonical: 1, value: -1};
  return {canonical: -1, value: 0};
}

export function referenceCopyRelease(verified, borrowers, total, released, scrubbed, unaccounted) {
  if (verified === -1) return -1;
  if (verified !== 1) return 0;
  const counts = [borrowers, total, released, scrubbed, unaccounted];
  if (counts.some(n => n < 0)) return -1;
  if (scrubbed > released || released > total) return -1;
  if (borrowers !== 0 || unaccounted !== 0) return -1;
  return released === total && scrubbed === total ? 1 : 0;
}
