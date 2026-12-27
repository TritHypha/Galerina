// Adapt generic hardware evidence to the execution supervisor's sensor interface.
import os from "node:os";
import { setTimeout as delay } from "node:timers/promises";

function counters(cpus) {
  const cores = cpus();
  if (!Array.isArray(cores) || !cores.length) return undefined;
  let idle = 0, total = 0;
  for (const c of cores) {
    const values = Object.values(c?.times ?? {});
    if (!values.length || !values.every(v => Number.isSafeInteger(v) && v >= 0)) return undefined;
    idle += c.times.idle;
    total += values.reduce((a, b) => a + b, 0);
  }
  return { idle, total, count: cores.length };
}

export function createSupervisorProvider(startService, kind, {
  cpus = () => os.cpus(), monotonic = () => performance.now(), wait = delay,
} = {}) {
  if (kind !== "cpu" && kind !== "gpu") throw new Error("unknown hardware scope");
  let closed = false, service, starting;
  return Object.freeze({
    async read() {
      const at = monotonic();
      try {
        if (closed) return { ok: false, verdict: 0 };
        starting ??= Promise.resolve().then(() => startService()).then(s => {
          service = s;
          if (closed) s.close();
          return s;
        });
        const current = await starting;
        if (closed) return { ok: false, verdict: 0 };
        const before = counters(cpus);
        const result = await current.read(kind);
        let after = counters(cpus);
        if (before && after && after.total === before.total) {
          await wait(25);
          after = counters(cpus);
        }
        if (closed || !before || !after || before.count !== after.count ||
            after.total <= before.total || after.idle < before.idle) return { ok: false, verdict: 0 };
        let load = Math.ceil(100 * (1 - (after.idle - before.idle) / (after.total - before.total)));
        if (!Number.isSafeInteger(load) || load < 0 || load > 100) return { ok: false, verdict: 0 };
        if (!result || ![-1, 0, 1].includes(result.verdict)) return { ok: false, verdict: 0 };
        let age = 0;
        if (result.verdict === 1) {
          if (!Array.isArray(result.devices) || !result.devices.length) return { ok: false, verdict: 0 };
          for (const d of result.devices) {
            if (d.verdict !== 1 || !d.reading || !Number.isSafeInteger(d.reading.ageMs) || d.reading.ageMs < 0) {
              return { ok: false, verdict: 0 };
            }
            age = Math.max(age, d.reading.ageMs);
            if (kind === "cpu") {
              if (!Number.isSafeInteger(d.reading.utilPct) || d.reading.utilPct < 0 || d.reading.utilPct > 100) {
                return { ok: false, verdict: 0 };
              }
              load = Math.max(load, d.reading.utilPct);
            }
          }
        }
        const verdict = result.verdict === 1 && load > 50 ? -1 : result.verdict;
        return { ok: true, verdict, at: at - age, cpu: { utilPct: load }, provenance: "GENERIC_HARDWARE_EVIDENCE" };
      } catch {
        return { ok: false, verdict: 0 };
      }
    },
    async close() {
      closed = true;
      if (service) service.close();
      else if (starting) {
        try { (await starting).close(); } catch {}
      }
    },
  });
}
