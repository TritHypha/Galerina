// One foreground child for a bounded series of matmuls. Nothing supplied by
// the caller selects code, raw device pointers, driver paths or entry names.
mod system;
use std::io::{Read, Write};
use std::ptr::null_mut;
use std::time::Instant;
use system::{Handle, resolve};

const CAP: usize = 512 * 512;
const PTX: &str = concat!(include_str!("tensor.ptx"), "\0");
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

macro_rules! bindings {
    ($($field:ident = $symbol:literal ($($arg:ty),*);)+) => {
        struct Driver { $($field:unsafe extern "system" fn($($arg),*)->i32,)+ }
        impl Driver {
            fn open()->Option<Self> {
                let h=system::library("nvcuda.dll")?;
                Some(Self{$($field:resolve!(h,$symbol,unsafe extern "system" fn($($arg),*)->i32),)+})
            }
        }
    }
}
bindings! {
    init="cuInit"(u32);
    count="cuDeviceGetCount"(*mut i32);
    get="cuDeviceGet"(*mut i32,i32);
    attr="cuDeviceGetAttribute"(*mut i32,i32,i32);
    retain="cuDevicePrimaryCtxRetain"(*mut Handle,i32);
    release="cuDevicePrimaryCtxRelease_v2"(i32);
    current="cuCtxSetCurrent"(Handle);
    load="cuModuleLoadData"(*mut Handle,*const u8);
    get_func="cuModuleGetFunction"(*mut Handle,Handle,*const u8);
    unload="cuModuleUnload"(Handle);
    alloc="cuMemAlloc_v2"(*mut u64,usize);
    upload="cuMemcpyHtoD_v2"(u64,*const u8,usize);
    read="cuMemcpyDtoH_v2"(*mut u8,u64,usize);
    launch="cuLaunchKernel"(Handle,u32,u32,u32,u32,u32,u32,u32,Handle,*mut Handle,*mut Handle);
    sync="cuCtxSynchronize"();
    zero="cuMemsetD8_v2"(u64,u8,usize);
    free="cuMemFree_v2"(u64);
}
fn check(status: i32) -> Result<()> {
    if status != 0 {
        return Err(format!("CUDA status {status}").into());
    }
    Ok(())
}
struct Engine {
    api: Driver,
    device: i32,
    bus: u32,
    module: Handle,
    kernels: [Handle; 2],
    base: u64,
}
impl Engine {
    fn open() -> Result<Self> {
        let api = Driver::open().ok_or("driver bindings")?;
        let mut device = 0;
        let mut count = 0;
        let mut context = null_mut();
        // SAFETY: use one device and a single context on this thread only.
        // The embedded PTX is NUL-terminated, with no external compiler flags.
        unsafe {
            check((api.init)(0))?;
            check((api.count)(&mut count))?;
            if count != 1 {
                return Err("ambiguous CUDA device".into());
            }
            check((api.get)(&mut device, 0))?;
            let attr = |key| -> Result<i32> {
                let mut v = 0;
                check((api.attr)(&mut v, key, device))?;
                Ok(v)
            };
            let bus = attr(33)?;
            if attr(75)? != 7 || attr(76)? != 5 || attr(50)? != 0 || !(0..=255).contains(&bus) {
                return Err("expected sm_75".into());
            }
            check((api.retain)(&mut context, device))?;
            let mut e = Engine {
                api,
                device,
                bus: bus as u32,
                module: null_mut(),
                kernels: [null_mut(); 2],
                base: 0,
            };
            check((e.api.current)(context))?;
            check((e.api.load)(&mut e.module, PTX.as_ptr()))?;
            for (idx, name) in [c"product_f16", c"product_s8"].iter().enumerate() {
                check((e.api.get_func)(
                    &mut e.kernels[idx],
                    e.module,
                    name.as_ptr().cast(),
                ))?;
            }
            check((e.api.alloc)(&mut e.base, CAP * 8))?;
            e.wipe()?;
            Ok(e)
        }
    }
    fn wipe(&self) -> Result<()> {
        // SAFETY: single fixed allocation. No request can change this size.
        unsafe {
            check((self.api.zero)(self.base, 0, CAP * 8))?;
            check((self.api.sync)())
        }
    }
    fn execute(&self, job: &Job, a: &[u8], b: &[u8], c: &mut [u8]) -> Result<[u32; 3]> {
        let ap = self.base;
        let bp = ap + (CAP * 2) as u64;
        let cp = bp + (CAP * 2) as u64;
        let ptr = |p: *const u64| p.cast_mut().cast();
        let mut params = [
            ptr(&ap),
            ptr(&bp),
            ptr(&cp),
            (&raw const job.n).cast_mut().cast(),
            (&raw const job.k).cast_mut().cast(),
        ];
        // SAFETY: dimension validation and fixed slices in serve() bound all
        // accesses to the two 512 KiB inputs and one 1 MiB output. Each
        // block contains exactly one complete warp. No partial tiles.
        unsafe {
            let start = Instant::now();
            check((self.api.upload)(ap, a.as_ptr(), a.len()))?;
            check((self.api.upload)(bp, b.as_ptr(), b.len()))?;
            check((self.api.sync)())?;
            let upload = elapsed(start)?;
            let dispatch = Instant::now();
            check((self.api.launch)(
                self.kernels[job.kind - 1],
                job.n / 16,
                job.m / 16,
                1,
                32,
                1,
                1,
                0,
                null_mut(),
                params.as_mut_ptr(),
                null_mut(),
            ))?;
            check((self.api.sync)())?;
            let run = elapsed(dispatch)?;
            let read = Instant::now();
            check((self.api.read)(c.as_mut_ptr(), cp, c.len()))?;
            let download = elapsed(read)?;
            self.wipe()?;
            Ok([upload, run, download])
        }
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        // SAFETY: best-effort cleanup on error as well as normal exit.
        unsafe {
            if self.base != 0 {
                let _ = self.wipe();
                (self.api.free)(self.base);
            }
            if !self.module.is_null() {
                (self.api.unload)(self.module);
            }
            (self.api.release)(self.device);
        }
    }
}
fn elapsed(t: Instant) -> Result<u32> {
    Ok(u32::try_from(t.elapsed().as_nanos().div_ceil(1000))?)
}
struct Job {
    kind: usize,
    m: u32,
    n: u32,
    k: u32,
}
fn serve() -> Result<()> {
    let mut input = std::io::stdin().lock();
    let mut output = std::io::stdout().lock();
    let engine = Engine::open()?;
    writeln!(output, "TC1 {} 75", engine.bus)?;
    output.flush()?;
    let mut arena = vec![0u8; CAP * 8];
    let (left, rest) = arena.split_at_mut(CAP * 2);
    let (right, result) = rest.split_at_mut(CAP * 2);
    for id in 1..=257 {
        let mut frame = [0u8; 20];
        input.read_exact(&mut frame)?;
        if frame == [0; 20] {
            return Ok(());
        }
        let v = |index: usize| u32::from_le_bytes(frame.as_chunks::<4>().0[index]);
        let job = Job {
            kind: v(1) as usize,
            m: v(2),
            n: v(3),
            k: v(4),
        };
        let Job { kind, m, n, k } = job;
        if id > 256
            || v(0) != id
            || !(1..=2).contains(&kind)
            || ![m, n, k]
                .iter()
                .all(|d| (16..=512).contains(d) && d % 16 == 0)
        {
            return Err("bad frame".into());
        }
        let width = 3 - kind;
        let a = &mut left[..width * (m * k) as usize];
        let b = &mut right[..width * (k * n) as usize];
        let c = &mut result[..4 * (m * n) as usize];
        input.read_exact(a)?;
        input.read_exact(b)?;
        writeln!(output, "READY {id}")?;
        output.flush()?;
        let mut control = [0];
        input.read_exact(&mut control)?;
        if control != [b'G'] {
            return Err("missing authorization".into());
        }
        let [up, run, down] = engine.execute(&job, a, b, c)?;
        writeln!(output, "DONE {id} {kind} {up} {run} {down}")?;
        output.write_all(c)?;
        output.flush()?;
        a.fill(0);
        b.fill(0);
        c.fill(0);
    }
    Err("job limit".into())
}
fn main() -> std::process::ExitCode {
    match serve() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            std::process::ExitCode::FAILURE
        }
    }
}
