// Read-only Node-API bridge. No input buffers, device settings or worker-provided samples.
mod system;
use std::ffi::CStr;
use std::ptr::null_mut;
use std::sync::OnceLock;
use system::{Handle, resolve};

type Query = unsafe extern "C" fn(Handle, *mut u32) -> i32;
type Pair = unsafe extern "C" fn(Handle, u32, *mut u32) -> i32;
struct Nvml {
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
            "nvmlDeviceGetCurrentClocksEventReasons",
            unsafe extern "C" fn(Handle, *mut u64) -> i32
        ),
    };
    // SAFETY: process lifetime library, one initialisation, no arguments.
    (unsafe { start() } == 0).then_some(api)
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
fn sample() -> Option<[u32; 11]> {
    static API: OnceLock<Option<Nvml>> = OnceLock::new();
    static DEVICE: OnceLock<Option<(usize, u32, u32)>> = OnceLock::new();
    let api = API.get_or_init(init).as_ref()?;
    let &(address, bus, device) = DEVICE.get_or_init(|| identify(api)).as_ref()?;
    let d = address as Handle;
    let mut x = [0u32; 11];
    let mut mem = [0; 3];
    let mut load = [0; 2];
    let mut bits = 0;
    // SAFETY: process lifetime NVML handle and correctly sized call-local outputs.
    unsafe {
        if (api.temperature)(d, 0, &mut x[1]) != 0
            || (api.threshold)(d, 1, &mut x[2]) != 0
            || (api.draw)(d, &mut x[3]) != 0
            || (api.board)(d, &mut x[4]) != 0
            || (api.limit)(d, &mut x[5]) != 0
            || (api.util)(d, &mut load) != 0
            || (api.memory)(d, &mut mem) != 0
            || (api.events)(d, &mut bits) != 0
        {
            return None;
        }
    }
    if mem[1] > mem[0] || mem[0] > 6144u64 << 20 || mem[0] == 0 {
        return None;
    }
    x[0] = bus;
    x[6] = load[0];
    x[7] = (mem[1] >> 20) as u32;
    x[8] = bits as u32;
    x[9] = (bits >> 32) as u32;
    x[10] = device;
    Some(x)
}

type Callback = extern "C" fn(Handle, Handle) -> Handle;
type Make = unsafe extern "C" fn(Handle, *const u8, usize, Callback, Handle, *mut Handle) -> i32;
type CopyBytes = unsafe extern "C" fn(Handle, usize, *const u32, *mut Handle, *mut Handle) -> i32;
extern "C" fn observe(env: Handle, _info: Handle) -> Handle {
    fn result(env: Handle) -> Option<Handle> {
        let copy = resolve!(null_mut(), "napi_create_buffer_copy", CopyBytes);
        let snapshot = sample()?;
        let mut value = null_mut();
        // SAFETY: Node copies all eleven words before the stack frame returns.
        (unsafe {
            copy(
                env,
                size_of_val(&snapshot),
                snapshot.as_ptr(),
                null_mut(),
                &mut value,
            )
        } == 0)
            .then_some(value)
    }
    result(env).unwrap_or(null_mut())
}
#[unsafe(no_mangle)]
extern "C" fn napi_register_module_v1(env: Handle, _exports: Handle) -> Handle {
    fn register(env: Handle) -> Option<Handle> {
        let make = resolve!(null_mut(), "napi_create_function", Make);
        let mut value = null_mut();
        // SAFETY: Node-API synchronous callback with a static name and no callback data.
        (unsafe { make(env, b"sample".as_ptr(), 6, observe, null_mut(), &mut value) } == 0)
            .then_some(value)
    }
    register(env).unwrap_or(null_mut())
}
