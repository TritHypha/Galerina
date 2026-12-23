// Reconstruct the previous source behavior only for historical pin comparisons.
export function historicalAdmission(source) {
  const start = source.indexOf("pure flow ownerOpsK3(");
  const end = source.indexOf("pure flow refusedReuseK3(", start);
  if (start < 0 || end <= start) throw Error("historical operation bounds");
  const section = source.slice(start, end);
  const current = "  if op < 0 { return -1 }\n  if op > 6 { return -1 }\n  if reply == -128 { return 0 }";
  const previous = "  if reply == -128 { return 0 }\n  if op < 0 { return -1 }\n  if op > 6 { return -1 }";
  if (section.split(current).length !== 2) throw Error("historical operation guard");
  return source.slice(0, start) + section.replace(current, previous) + source.slice(end);
}
