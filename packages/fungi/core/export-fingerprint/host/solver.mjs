// Untrusted generator for export fingerprint certificates.
// The host checks every proposal with the independent .fungi policy.
import { createHash } from "node:crypto";

const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function fingerprintConsumer(snapshot, imports) {
  const flows = new Map(snapshot.flows.map(f => [f.name, f]));
  const entries = [];
  for (const name of [...imports].sort(order)) {
    const root = flows.get(name);
    if (!root || root.visibility !== "exported") {
      entries.push([name, "unavailable"]);
      continue;
    }
    const seen = new Set([name]);
    const queue = [name];
    while (queue.length) {
      const f = flows.get(queue.shift());
      if (f.visibility === "private" || f.inlining !== -1) {
        for (const call of f.calls) {
          if (!seen.has(call)) {
            seen.add(call);
            queue.push(call);
          }
        }
      }
    }
    entries.push([name, [...seen].sort(order)]);
  }
  const content = entries.map(([name, included]) => {
    if (included === "unavailable") return [name, "unavailable"];
    return [name, included.map(n => {
      const f = flows.get(n);
      const expanded = f.visibility === "private" || f.inlining !== -1;
      return [
        f.name, f.visibility, f.params.map(p => [p.name, p.type]), f.returns,
        [...f.effects].sort(order), f.contract, f.inlining, f.pure,
        expanded ? [f.body, [...f.calls].sort(order)] : "interface-only",
      ];
    })];
  });
  return {
    entries,
    fingerprint: hash(["galerina.export-fingerprint.consumer.v1", snapshot.module, snapshot.compiler, snapshot.policyVersion, content]),
  };
}

export function solveExportFingerprint(problem, binding) {
  const consumers = problem.consumers.map(c => {
    const before = fingerprintConsumer(problem.previous, c.imports);
    const after = fingerprintConsumer(problem.current, c.imports);
    const skip = problem.previous.checked === 1 && problem.current.checked === 1 &&
      before.fingerprint === after.fingerprint &&
      after.entries.every(([, included]) => included !== "unavailable");
    return {
      name: c.name,
      previous: before.entries.map(([flow, included]) => ({ flow, included: included === "unavailable" ? [] : included })),
      current: after.entries.map(([flow, included]) => ({ flow, included: included === "unavailable" ? [] : included })),
      previousFingerprint: before.fingerprint,
      currentFingerprint: after.fingerprint,
      action: skip ? "skip" : "rebuild",
    };
  });
  return { schema: "galerina.export-fingerprint.v1", binding, consumers };
}
