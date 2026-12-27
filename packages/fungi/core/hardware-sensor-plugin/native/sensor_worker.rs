// Read-only. One device, one library, no setters.
mod system;
use std::ffi::CStr;
use std::io::{Read, Write};
use std::ptr::null_mut;
use std::time::Instant;
use system::{Handle, resolve};

type Query = unsafe extern "C" fn(Handle, *mut u32) -> i32;
type Pair = unsafe extern "C" fn(Handle, u32, *mut u32) -> i32;
struct Nvml {
    shutdown: unsafe extern "C" fn() -> i32,
    clock: Pair,
    enforced: Query,
    count: unsafe extern "C" fn(*mut u32) -> i32,
    index: unsafe extern "C" fn(u32, *mut Handle) -> i32,
    name: unsafe extern "C" fn(Handle, *mut u8, u32) -> i32,
    pci: unsafe extern "C" fn(Handle, *mut Pci) -> i32,
    temperature: Pair,
    threshold: Pair,
    draw: Query,
    limit: Query,
    board: Query,
    util: unsafe extern "C" fn(Handle, *mut [u32; 2]) -> i32,
    memory: unsafe extern "C" fn(Handle, *mut [u64; 3]) -> i32,
    events: unsafe extern "C" fn(Handle, *mut u64) -> i32,
}
#[repr(C)]
#[derive(Default)]
struct Pci {
    legacy: [u8; 16],
    domain: u32,
    bus: u32,
    device: u32,
    id: u32,
    sub_id: u32,
    bus_id: [u8; 32],
}

fn init() -> Option<Nvml> {
    let h = system::library("nvml.dll")?;
    let start = resolve!(h, "nvmlInit_v2", unsafe extern "C" fn() -> i32);
    let api = Nvml {
        shutdown: resolve!(h, "nvmlShutdown", unsafe extern "C" fn() -> i32),
        clock: resolve!(h, "nvmlDeviceGetClockInfo", Pair),
        enforced: resolve!(h, "nvmlDeviceGetEnforcedPowerLimit", Query),
        count: resolve!(
            h,
            "nvmlDeviceGetCount_v2",
            unsafe extern "C" fn(*mut u32) -> i32
        ),
        index: resolve!(
            h,
            "nvmlDeviceGetHandleByIndex_v2",
            unsafe extern "C" fn(u32, *mut Handle) -> i32
        ),
        name: resolve!(
            h,
            "nvmlDeviceGetName",
            unsafe extern "C" fn(Handle, *mut u8, u32) -> i32
        ),
        pci: resolve!(
            h,
            "nvmlDeviceGetPciInfo_v3",
            unsafe extern "C" fn(Handle, *mut Pci) -> i32
        ),
        temperature: resolve!(h, "nvmlDeviceGetTemperature", Pair),
        threshold: resolve!(h, "nvmlDeviceGetTemperatureThreshold", Pair),
        draw: resolve!(h, "nvmlDeviceGetPowerUsage", Query),
        limit: resolve!(h, "nvmlDeviceGetPowerManagementLimit", Query),
        board: resolve!(h, "nvmlDeviceGetPowerManagementDefaultLimit", Query),
        util: resolve!(
            h,
            "nvmlDeviceGetUtilizationRates",
            unsafe extern "C" fn(Handle, *mut [u32; 2]) -> i32
        ),
        memory: resolve!(
            h,
            "nvmlDeviceGetMemoryInfo",
            unsafe extern "C" fn(Handle, *mut [u64; 3]) -> i32
        ),
        events: resolve!(
            h,
            "nvmlDeviceGetCurrentClocksThrottleReasons",
            unsafe extern "C" fn(Handle, *mut u64) -> i32
        ),
    };
    // SAFETY: process lifetime library, one initialisation, no arguments.
    if unsafe { start() } != 0 {
        std::mem::forget(api);
        return None;
    }
    Some(api)
}

// Bind one device for the lifetime of this observer. Never rebind after loss.
// A stale handle that cannot return every dynamic counter refuses the sample.
fn identify(api: &Nvml) -> Option<(usize, u32, u32)> {
    let mut d = null_mut();
    let mut pci = Pci::default();
    let mut name = [0; 128];
    let mut count = 0;
    // SAFETY: NVML receives fixed-size outputs matching its C declaration. No JS input.
    unsafe {
        if (api.count)(&mut count) != 0
            || count != 1
            || (api.index)(0, &mut d) != 0
            || d.is_null()
            || (api.name)(d, name.as_mut_ptr(), 128) != 0
            || CStr::from_bytes_until_nul(&name).ok()? != c"NVIDIA GeForce RTX 2060"
            || (api.pci)(d, &mut pci) != 0
            || pci.domain != 0
            || pci.bus > 255
        {
            return None;
        }
    }
    Some((d as usize, pci.bus, pci.device))
}
impl Drop for Nvml {
    fn drop(&mut self) {
        unsafe {
            (self.shutdown)();
        }
    }
}

fn gpu(api: &Nvml, d: Handle) -> Option<[u64; 12]> {
    let mut t = 0;
    let mut slow = 0;
    let mut draw = 0;
    let mut limit = 0;
    let mut enforced = 0;
    let mut clock = 0;
    let mut board = 0;
    let mut bits = 0;
    let mut mem = [0; 3];
    let mut load = [0; 2];
    // SAFETY: live device handle with fixed width output arguments.
    unsafe {
        if (api.temperature)(d, 0, &mut t) != 0
            || (api.threshold)(d, 1, &mut slow) != 0
            || (api.draw)(d, &mut draw) != 0
            || (api.limit)(d, &mut limit) != 0
            || (api.enforced)(d, &mut enforced) != 0
            || (api.clock)(d, 1, &mut clock) != 0
            || (api.board)(d, &mut board) != 0
            || (api.util)(d, &mut load) != 0
            || (api.events)(d, &mut bits) != 0
            || (api.memory)(d, &mut mem) != 0
        {
            return None;
        }
    }
    Some([
        t.into(),
        slow.into(),
        draw.into(),
        limit.into(),
        enforced.into(),
        clock.into(),
        load[0].into(),
        bits,
        mem[1] >> 20,
        mem[2] >> 20,
        board.into(),
        mem[0] >> 20,
    ])
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn OpenFileMappingW(access: u32, inherit: i32, name: *const u16) -> Handle;
    fn MapViewOfFile(h: Handle, access: u32, hi: u32, lo: u32, bytes: usize) -> *const u8;
    fn UnmapViewOfFile(p: *const u8) -> i32;
    fn CloseHandle(h: Handle) -> i32;
    fn GetSystemTimes(idle: *mut u64, kernel: *mut u64, user: *mut u64) -> i32;
}
fn clocks() -> Option<(u64, u64)> {
    let (mut a, mut b, mut c) = (0, 0, 0);
    if unsafe { GetSystemTimes(&mut a, &mut b, &mut c) } == 0 {
        return None;
    }
    Some((a, b.checked_add(c)?))
}
struct Mapping(Handle);
impl Drop for Mapping {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}
impl Mapping {
    fn copy(&self, size: usize) -> Option<Vec<u8>> {
        // Ask the OS for precisely this many readable bytes. Never use a
        // size from shared memory without capping and checking it first.
        if !(44..=4194304).contains(&size) {
            return None;
        }
        unsafe {
            let p = MapViewOfFile(self.0, 4, 0, 0, size);
            if p.is_null() {
                return None;
            }
            let mut bytes = vec![0u8; size];
            std::ptr::copy_nonoverlapping(p, bytes.as_mut_ptr(), size);
            UnmapViewOfFile(p);
            Some(bytes)
        }
    }
}
fn thermal() -> Option<[i64; 5]> {
    let name: Vec<u16> = r"Global\HWiNFO_SENS_SM2"
        .encode_utf16()
        .chain([0])
        .collect();
    let handle = unsafe { OpenFileMappingW(4, 0, name.as_ptr()) };
    if handle.is_null() {
        return None;
    }
    let m = Mapping(handle);
    let hdr = m.copy(44)?;
    let u = |i| u32::from_le_bytes(hdr[i..i + 4].try_into().unwrap()) as usize;
    let (pos, step, n) = (u(32), u(36), u(40));
    if u(0) != u32::from_le_bytes(*b"HWiS") as usize
        || u(4) != 2
        || pos < 44
        || !(316..=2048).contains(&step)
        || !(1..=4096).contains(&n)
    {
        return None;
    }
    let poll = i64::from_le_bytes(hdr[12..20].try_into().ok()?);
    let age = (std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs() as i64)
        .checked_sub(poll)?;
    if !(0..=2).contains(&age) {
        return None;
    }
    let data = m.copy(pos.checked_add(step * n)?)?;
    if data[..44] != hdr || hdr != m.copy(44)? {
        return None;
    }
    let mut values = [-128, -128, -128, -128, age * 1000 + 999];
    for r in data[pos..].chunks_exact(step) {
        let label = r[12..140].split(|x| *x == 0).next()?;
        let typ = u32::from_le_bytes(r[0..4].try_into().ok()?);
        let val = f64::from_le_bytes(r[284..292].try_into().ok()?);
        if !val.is_finite() || val < 0.0 {
            continue;
        }
        let idx = match (label, typ) {
            (b"CPU Package", 1) => 0,
            (b"CPU Package Power", 5) => 1,
            (b"Core Clocks", 6) | (b"Core 0 Clock", 6) => 2,
            (b"Package/Ring Thermal Throttling", 8) | (b"Core Thermal Throttling", 8) => 3,
            _ => continue,
        };
        values[idx] = values[idx].max(val.ceil() as i64);
    }
    Some(values)
}
fn serve() -> Option<()> {
    let mut input = std::io::stdin().lock();
    let mut out = std::io::stdout().lock();
    let api = init()?;
    let (d, _, _) = identify(&api)?;
    let mut last = clocks();
    for seq in 1..=u32::MAX {
        let mut word = [0; 4];
        input.read_exact(&mut word).ok()?;
        if word == [0; 4] {
            return Some(());
        }
        if u32::from_le_bytes(word) != seq {
            return None;
        }
        let start = Instant::now();
        let g = gpu(&api, d as Handle)?;
        let cur = clocks();
        let util = last
            .zip(cur)
            .and_then(|((i, t), (j, u))| {
                let total = u.checked_sub(t)?;
                let busy = total.checked_sub(j.checked_sub(i)?)?;
                busy.checked_mul(100)?.checked_div(total)
            })
            .map(|x| x as i64)
            .unwrap_or(-128);
        last = cur;
        let fields = thermal().unwrap_or([-128; 5]);
        let us = start.elapsed().as_micros();
        writeln!(out, "[{}, [{:?},{:?},{}], {}]", seq, g, fields, util, us).ok()?;
        out.flush().ok()?;
    }
    None
}
fn main() -> std::process::ExitCode {
    if serve().is_some() {
        std::process::ExitCode::SUCCESS
    } else {
        std::process::ExitCode::FAILURE
    }
}
