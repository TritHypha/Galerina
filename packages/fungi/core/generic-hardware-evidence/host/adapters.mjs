// Read-only hardware discovery and normalized sensor adapters.
// Missing measurements remain UNKNOWN (-128); no adapter writes to hardware.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const EVIDENCE_SCHEMA = "galerina-hardware-evidence/v2";
export const UNKNOWN = -128;

const CPU_HWMON = /^(coretemp|k10temp|zenpower|cpu_thermal|cpu-thermal|cpu|soc_thermal|soc-thermal|arm.*|scpi_sensors|k10temp.*)$/i;
const GPU_HWMON = /^(amdgpu|radeon|nouveau|nvidia|i915|xe|panfrost|panthor|lima|msm|asahi)$/i;
const CPU_ZONE = /^(x86_pkg_temp|cpu[-_]?thermal|cpu\d*[-_]?thermal|cpu\d*|soc[-_]?thermal|soc\d*|arm.*|tsens.*cpu.*|bigcore.*|littlecore.*)$/i;

function vendorOf(text) {
  const s = String(text || "").toLowerCase();
  if (/0x10de|nvidia|geforce|nouveau/.test(s)) return "nvidia";
  if (/0x1002|0x1022|amd|radeon|ryzen|epyc|k10temp|zenpower/.test(s)) return "amd";
  if (/0x8086|intel|coretemp|i915|\bxe\b/.test(s)) return "intel";
  if (/apple|asahi/.test(s)) return "apple";
  if (/qualcomm|snapdragon|adreno|msm/.test(s)) return "qualcomm";
  if (/arm|cortex|mali|panfrost|panther|panthor|lima/.test(s)) return "arm";
  return "unknown";
}

function clean(text, fallback = "unknown") {
  const s = String(text ?? "").replace(/[^\x20-\x7e]/g, "").trim().slice(0, 120);
  return s || fallback;
}

function finite(v) { return typeof v === "number" && Number.isFinite(v); }
function ceilOrUnknown(v) { return finite(v) && v >= 0 && v <= 1000000 ? Math.ceil(v) : UNKNOWN; }
function maxKnown(values) {
  const known = values.filter(v => finite(v) && v !== UNKNOWN);
  return known.length ? Math.max(...known) : UNKNOWN;
}

export function createSysfsReader(root = "/sys") {
  const base = path.resolve(root);
  const resolve = (relative) => {
    const full = path.resolve(base, relative);
    if (full !== base && !full.startsWith(base + path.sep)) throw new Error("sensor path escapes sysfs");
    return full;
  };
  return Object.freeze({
    list(relative) {
      try { return fs.readdirSync(resolve(relative)).sort().slice(0, 1024); }
      catch { return []; }
    },
    text(relative) {
      try {
        const fd = fs.openSync(resolve(relative), fs.constants.O_RDONLY);
        try {
          const b = Buffer.alloc(4096);
          const n = fs.readSync(fd, b, 0, b.length, 0);
          return b.subarray(0, n).toString("utf8").trim();
        } finally { fs.closeSync(fd); }
      } catch { return undefined; }
    },
  });
}

function numeric(reader, file, scale = 1) {
  const t = reader.text(file);
  if (typeof t !== "string" || !/^-?\d+$/.test(t)) return UNKNOWN;
  const n = Number(t) / scale;
  return Number.isSafeInteger(Number(t)) && Number.isFinite(n) ? n : UNKNOWN;
}

function cpuDescription(system) {
  const cores = system.cpus();
  const model = clean(cores[0]?.model);
  const arch = clean(system.arch());
  let vendor = vendorOf(model);
  if (vendor === "unknown" && /^(arm|arm64)$/.test(arch)) vendor = "arm";
  return { model, arch, vendor, cores };
}

function cpuCounters(cores) {
  if (!Array.isArray(cores) || cores.length === 0) return undefined;
  let idle = 0, total = 0;
  for (const c of cores) {
    const values = Object.values(c?.times ?? {});
    if (!values.length || !values.every(v => Number.isSafeInteger(v) && v >= 0)) return undefined;
    idle += c.times.idle;
    total += values.reduce((a, b) => a + b, 0);
  }
  return { idle, total, count: cores.length };
}

function loadBetween(a, b) {
  if (!a || !b || a.count !== b.count || b.total <= a.total || b.idle < a.idle) return UNKNOWN;
  const load = Math.ceil(100 * (1 - (b.idle - a.idle) / (b.total - a.total)));
  return load >= 0 && load <= 100 ? load : UNKNOWN;
}

function reading(device, fields, ageMs = 0) {
  return Object.freeze({
    schema: EVIDENCE_SCHEMA,
    deviceId: device.id,
    kind: device.kind,
    vendor: device.vendor,
    model: device.model,
    arch: device.arch,
    tempC: fields.tempC ?? UNKNOWN,
    limitC: fields.limitC ?? UNKNOWN,
    powerW: fields.powerW ?? UNKNOWN,
    ratedW: fields.ratedW ?? UNKNOWN,
    clockMHz: fields.clockMHz ?? UNKNOWN,
    utilPct: fields.utilPct ?? UNKNOWN,
    throttle: fields.throttle ?? UNKNOWN,
    ageMs,
  });
}

const defaultSystem = Object.freeze({
  cpus: () => os.cpus(),
  arch: () => os.arch(),
  platform: () => os.platform(),
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createLinuxAdapter({ reader = createSysfsReader(), system = defaultSystem, wait = delay, now = () => performance.now() } = {}) {
  function hwmonDirs() {
    return reader.list("class/hwmon").filter(n => /^hwmon\d+$/.test(n)).map(n => "class/hwmon/" + n);
  }
  function gpuHwmon(card) {
    const dir = card + "/device/hwmon";
    return reader.list(dir).filter(n => /^hwmon\d+$/.test(n)).map(n => dir + "/" + n);
  }
  function discover() {
    const cpu = cpuDescription(system);
    const devices = [];
    if (cpu.cores.length) {
      devices.push({ id: "linux:cpu:0", kind: "cpu", vendor: cpu.vendor, model: cpu.model, arch: cpu.arch, adapter: "linux-sysfs" });
    }
    for (const card of reader.list("class/drm").filter(n => /^card\d+$/.test(n))) {
      const dir = "class/drm/" + card;
      const vendorId = reader.text(dir + "/device/vendor");
      const deviceId = reader.text(dir + "/device/device");
      const monitors = gpuHwmon(dir);
      const driver = monitors.length ? reader.text(monitors[0] + "/name") : undefined;
      devices.push({
        id: "linux:gpu:" + card, kind: "gpu",
        vendor: vendorOf(vendorId || driver),
        model: clean([vendorId, deviceId].filter(Boolean).join(":") || driver),
        arch: cpu.arch, adapter: "linux-sysfs",
      });
    }
    // Some ARM and integrated GPUs expose hwmon without a DRM card.
    const attached = new Set();
    for (const d of devices.filter(d => d.kind === "gpu")) {
      for (const h of gpuHwmon("class/drm/" + d.id.split(":")[2])) attached.add(h);
    }
    for (const h of hwmonDirs()) {
      const name = reader.text(h + "/name");
      if (!GPU_HWMON.test(name || "")) continue;
      const represented = [...attached].some(a => reader.text(a + "/name") === name);
      if (represented) continue;
      devices.push({ id: "linux:gpu:" + h.split("/")[2], kind: "gpu", vendor: vendorOf(name),
        model: clean(name), arch: cpu.arch, adapter: "linux-sysfs" });
    }
    return devices.map(d => Object.freeze(d));
  }

  function temperatures(dirs) {
    const temps = [], limits = [];
    for (const h of dirs) {
      for (const f of reader.list(h).filter(n => /^temp\d+_input$/.test(n))) {
        const prefix = h + "/" + f.replace(/_input$/, "");
        if (reader.text(prefix + "_fault") === "1") { temps.push(UNKNOWN); continue; }
        temps.push(ceilOrUnknown(numeric(reader, h + "/" + f, 1000)));
        const limit = [numeric(reader, prefix + "_crit", 1000), numeric(reader, prefix + "_max", 1000)]
          .filter(v => v > 0);
        if (limit.length) limits.push(Math.floor(Math.min(...limit)));
      }
    }
    return { temps, limits };
  }

  function power(dirs) {
    const powers = [], caps = [];
    for (const h of dirs) {
      let p = numeric(reader, h + "/power1_input", 1000000);
      if (p === UNKNOWN) p = numeric(reader, h + "/power1_average", 1000000);
      if (p !== UNKNOWN) powers.push(ceilOrUnknown(p));
      const cap = numeric(reader, h + "/power1_cap", 1000000);
      if (cap > 0) caps.push(Math.floor(cap));
    }
    return { powerW: maxKnown(powers), ratedW: caps.length ? Math.min(...caps) : UNKNOWN };
  }

  async function read(device) {
    const start = now();
    if (device.kind === "cpu" && device.id === "linux:cpu:0") {
      const dirs = hwmonDirs().filter(h => CPU_HWMON.test(reader.text(h + "/name") || ""));
      const t = temperatures(dirs);
      for (const z of reader.list("class/thermal").filter(n => /^thermal_zone\d+$/.test(n))) {
        const dir = "class/thermal/" + z;
        if (!CPU_ZONE.test(reader.text(dir + "/type") || "")) continue;
        t.temps.push(ceilOrUnknown(numeric(reader, dir + "/temp", 1000)));
        for (const f of reader.list(dir).filter(n => /^trip_point_\d+_type$/.test(n))) {
          const type = reader.text(dir + "/" + f);
          if (type === "critical" || type === "hot") {
            const v = numeric(reader, dir + "/" + f.replace(/_type$/, "_temp"), 1000);
            if (v > 0) t.limits.push(Math.floor(v));
          }
        }
      }
      const rapl = "class/powercap/intel-rapl:0";
      const energy0 = numeric(reader, rapl + "/energy_uj");
      const throttle = () => {
        const values = [];
        for (const c of reader.list("devices/system/cpu").filter(n => /^cpu\d+$/.test(n))) {
          for (const f of ["core_throttle_count", "package_throttle_count"]) {
            const v = numeric(reader, "devices/system/cpu/" + c + "/thermal_throttle/" + f);
            if (v !== UNKNOWN) values.push(c + ":" + f + ":" + v);
          }
        }
        return values;
      };
      const th0 = throttle();
      const c0 = cpuCounters(system.cpus());
      const t0 = now();
      await wait(25);
      const c1 = cpuCounters(system.cpus());
      const energy1 = numeric(reader, rapl + "/energy_uj");
      const elapsed = now() - t0;
      const th1 = throttle();
      const p = power(dirs);
      let powerW = p.powerW;
      if (powerW === UNKNOWN && energy0 >= 0 && energy1 >= energy0 && elapsed > 0) {
        powerW = Math.ceil((energy1 - energy0) / 1000 / elapsed);
      }
      let ratedW = p.ratedW;
      const raplCap = numeric(reader, rapl + "/constraint_0_power_limit_uw", 1000000);
      if (raplCap > 0) ratedW = ratedW === UNKNOWN ? Math.floor(raplCap) : Math.min(ratedW, Math.floor(raplCap));
      const clocks = reader.list("devices/system/cpu").filter(n => /^cpu\d+$/.test(n))
        .map(n => numeric(reader, "devices/system/cpu/" + n + "/cpufreq/scaling_cur_freq", 1000))
        .filter(v => v > 0).map(Math.floor);
      let throttled = UNKNOWN;
      if (th0.length && th0.length === th1.length) throttled = th0.join("|") === th1.join("|") ? 0 : 1;
      return reading(device, {
        tempC: t.temps.includes(UNKNOWN) ? UNKNOWN : maxKnown(t.temps),
        limitC: t.limits.length ? Math.min(...t.limits) : UNKNOWN,
        powerW, ratedW,
        clockMHz: clocks.length ? Math.max(...clocks) : UNKNOWN,
        utilPct: loadBetween(c0, c1), throttle: throttled,
      }, Math.ceil(now() - start));
    }
    if (device.kind === "gpu" && /^linux:gpu:(card|hwmon)\d+$/.test(device.id)) {
      const name = device.id.split(":")[2];
      const dirs = name.startsWith("card") ? gpuHwmon("class/drm/" + name) : ["class/hwmon/" + name];
      const t = temperatures(dirs);
      const p = power(dirs);
      const card = name.startsWith("card") ? "class/drm/" + name : "";
      let util = card ? numeric(reader, card + "/device/gpu_busy_percent") : UNKNOWN;
      let clock = UNKNOWN;
      for (const h of dirs) {
        const f = numeric(reader, h + "/freq1_input", 1000000);
        if (f > 0) clock = Math.max(clock, Math.floor(f));
      }
      if (clock === UNKNOWN && card) {
        const f = numeric(reader, card + "/gt_cur_freq_mhz");
        if (f > 0) clock = f;
      }
      let throttle = UNKNOWN;
      for (const h of dirs) {
        for (const f of reader.list(h).filter(n => /^temp\d+_(alarm|crit_alarm|emergency_alarm)$/.test(n))) {
          const v = numeric(reader, h + "/" + f);
          if (v === 1) throttle = 1;
          else if (v === 0 && throttle !== 1) throttle = 0;
        }
      }
      return reading(device, {
        tempC: t.temps.includes(UNKNOWN) ? UNKNOWN : maxKnown(t.temps),
        limitC: t.limits.length ? Math.min(...t.limits) : UNKNOWN,
        powerW: p.powerW, ratedW: p.ratedW, clockMHz: clock,
        utilPct: Number.isInteger(util) && util >= 0 && util <= 100 ? util : UNKNOWN,
        throttle,
      }, Math.ceil(now() - start));
    }
    throw new Error("unknown Linux device");
  }
  return Object.freeze({ name: "linux-sysfs", discover, read });
}

function cstr(b, start, length) {
  const part = b.subarray(start, start + length);
  const end = part.indexOf(0);
  return part.subarray(0, end < 0 ? part.length : end).toString("latin1");
}

// Parse a bounded copy of HWiNFO's read-only shared-memory layout.
export function parseHwinfoSnapshot(input, nowMs = Date.now()) {
  if (!Buffer.isBuffer(input) || input.length < 44 || input.length > 4194304) throw new Error("invalid HWiNFO snapshot");
  const b = input;
  if (b.readUInt32LE(0) !== 0x48576953 || b.readUInt32LE(4) !== 2) throw new Error("unsupported HWiNFO snapshot");
  const poll = Number(b.readBigInt64LE(12));
  const ageMs = nowMs - poll * 1000;
  if (!Number.isSafeInteger(poll) || ageMs < 0 || ageMs > 3000) throw new Error("stale HWiNFO snapshot");
  const so = b.readUInt32LE(20), ss = b.readUInt32LE(24), sn = b.readUInt32LE(28);
  const ro = b.readUInt32LE(32), rs = b.readUInt32LE(36), rn = b.readUInt32LE(40);
  if (so < 44 || ss < 264 || ss > 2048 || sn < 1 || sn > 1024 || so + ss * sn > b.length ||
      ro < 44 || rs < 292 || rs > 2048 || rn < 1 || rn > 4096 || ro + rs * rn > b.length) {
    throw new Error("invalid HWiNFO sections");
  }
  const sensors = [];
  for (let i = 0; i < sn; i++) {
    const at = so + i * ss;
    sensors.push({ id: b.readUInt32LE(at), instance: b.readUInt32LE(at + 4), name: clean(cstr(b, at + 8, 128)), readings: [] });
  }
  for (let i = 0; i < rn; i++) {
    const at = ro + i * rs;
    const index = b.readUInt32LE(at + 4);
    if (index >= sn) throw new Error("invalid HWiNFO sensor index");
    const value = b.readDoubleLE(at + 284);
    sensors[index].readings.push({
      type: b.readUInt32LE(at), label: cstr(b, at + 12, 128),
      unit: cstr(b, at + 268, 16), value: Number.isFinite(value) ? value : undefined,
    });
  }
  return { ageMs, sensors };
}

function hwinfoKind(name) {
  if (/^GPU\b|^(NVIDIA|AMD Radeon|Radeon|Intel\(R\) (Arc|UHD|Iris|HD)|Intel Arc)/i.test(name)) return "gpu";
  if (/^CPU\b/i.test(name)) return "cpu";
  return undefined;
}

export function createHwinfoAdapter({ snapshot, system = defaultSystem, now = () => Date.now() }) {
  function capture() {
    if (typeof snapshot !== "function") throw new Error("HWiNFO shared memory is unavailable");
    const parsed = parseHwinfoSnapshot(snapshot(), now());
    const cpu = cpuDescription(system);
    const devices = [];
    const seen = new Set();
    for (const s of parsed.sensors) {
      const kind = hwinfoKind(s.name);
      if (!kind) continue;
      const id = "hwinfo:" + kind + ":" + s.id.toString(16) + ":" + s.instance.toString(16);
      if (seen.has(id)) throw new Error("duplicate HWiNFO device");
      seen.add(id);
      devices.push({ device: Object.freeze({ id, kind, vendor: vendorOf(s.name) === "unknown" && kind === "cpu" ? cpu.vendor : vendorOf(s.name),
        model: s.name, arch: cpu.arch, adapter: "hwinfo" }), sensor: s });
    }
    return { parsed, devices };
  }
  return Object.freeze({
    name: "hwinfo",
    discover() { return capture().devices.map(d => d.device); },
    async read(device) {
      const { parsed, devices } = capture();
      const found = devices.find(d => d.device.id === device.id);
      if (!found || found.device.model !== device.model) throw new Error("HWiNFO device disappeared or changed");
      const rows = found.sensor.readings;
      const pick = (type, pattern, unit) => {
        const matches = rows.filter(r => r.type === type && pattern.test(r.label));
        if (matches.some(r => !finite(r.value) || r.value < 0 || (unit && !unit.test(r.unit)))) return UNKNOWN;
        return matches.length ? Math.max(...matches.map(r => r.value)) : UNKNOWN;
      };
      const cpu = device.kind === "cpu";
      const temp = pick(1, cpu ? /^(CPU Package|CPU \(Tctl\/Tdie\)|CPU \(Tctl\)|CPU Die.*|CPU Temperature|CPU.*Temperature|SoC Temperature|CPU)$/i
        : /^(GPU Temperature|GPU Hot Spot Temperature|GPU Hotspot Temperature)$/i, /C$/i);
      const power = pick(5, cpu ? /^(CPU Package Power|CPU PPT|Package Power|SoC Power|CPU Power)$/i
        : /^(GPU Power|GPU Package Power|GPU ASIC Power|Total Board Power|GPU Board Power)$/i, /^W$/i);
      const rated = pick(5, cpu ? /^(CPU Power Limit.*|Package Power Limit.*|PPT Limit|CPU PPT Limit)$/i
        : /^(GPU Power Limit|GPU Power Limit.*|Board Power Limit)$/i, /^W$/i);
      const clock = pick(6, cpu ? /^(Core Clocks|Core \d+ Clock|P-core \d+ Clock|E-core \d+ Clock|CPU Clock)$/i
        : /^GPU Clock$/i, /^MHz$/i);
      const util = pick(7, cpu ? /^Total CPU Usage$/i : /^GPU Core Load$/i, /^%$/);
      const throttle = pick(8, cpu ? /(Thermal Throttling|Power Limit Exceeded|PROCHOT)/i
        : /(Performance Limit.*|Thermal Throttling|Power Limit Exceeded)/i);
      const limit = pick(1, cpu ? /^(CPU Temperature Limit|TjMax)$/i : /^(GPU Temperature Limit|GPU Thermal Limit)$/i, /C$/i);
      return reading(device, {
        tempC: ceilOrUnknown(temp),
        // Conservative fallback limits only tighten the generic policy; they never raise it.
        limitC: limit === UNKNOWN ? (cpu ? 100 : 85) : Math.floor(limit),
        powerW: ceilOrUnknown(power),
        ratedW: rated === UNKNOWN ? UNKNOWN : Math.floor(rated),
        clockMHz: clock === UNKNOWN ? UNKNOWN : Math.floor(clock),
        utilPct: ceilOrUnknown(util),
        throttle: throttle === UNKNOWN ? UNKNOWN : (throttle > 0 ? 1 : 0),
      }, parsed.ageMs);
    },
  });
}

// Platforms without a qualified thermal adapter still report discovered CPUs,
// but their readings remain unknown.
export function createOsInventoryAdapter({ system = defaultSystem } = {}) {
  return Object.freeze({
    name: "os-inventory",
    discover() {
      const cpu = cpuDescription(system);
      return cpu.cores.length ? [Object.freeze({ id: "os:cpu:0", kind: "cpu", vendor: cpu.vendor,
        model: cpu.model, arch: cpu.arch, adapter: "os-inventory" })] : [];
    },
    async read(device) { return reading(device, {}); },
  });
}

export function discoverHardware({ platform = os.platform(), linux, hwinfo, system = defaultSystem } = {}) {
  const adapters = [];
  if (platform === "linux") adapters.push(linux ?? createLinuxAdapter({ system }));
  if (platform === "win32" && hwinfo) adapters.push(hwinfo);
  const devices = [];
  const errors = [];
  for (const adapter of adapters) {
    try {
      for (const device of adapter.discover()) {
        if (devices.some(d => d.device.id === device.id)) throw new Error("duplicate hardware device");
        devices.push({ device, adapter });
      }
    } catch (e) {
      errors.push(Object.freeze({ adapter: adapter.name, reason: String(e?.message || e) }));
    }
  }
  if (!devices.some(d => d.device.kind === "cpu")) {
    const adapter = createOsInventoryAdapter({ system });
    for (const device of adapter.discover()) devices.push({ device, adapter });
  }
  return Object.freeze({
    devices: Object.freeze(devices.map(d => d.device)),
    errors: Object.freeze(errors),
    async read(id) {
      const found = devices.find(d => d.device.id === id);
      if (!found) throw new Error("unknown hardware device");
      return found.adapter.read(found.device);
    },
  });
}
