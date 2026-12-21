//! Minimal OpenCL 1.2 surface for one in-order queue. No caller-supplied
//! source, compiler options, kernel names, DLL paths or local work sizes.
use super::{Request, Result};
use std::ffi::{c_char, c_void};
use std::ptr::{null, null_mut};
use std::time::Instant;

type Handle = *mut c_void;
type Release = unsafe extern "system" fn(Handle) -> i32;
type ContextNotify = Option<unsafe extern "system" fn(*const c_char, *const c_void, usize, Handle)>;
type ProgramNotify = Option<unsafe extern "system" fn(Handle, Handle)>;

#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryExW(name: *const u16, file: Handle, flags: u32) -> Handle;
    fn GetProcAddress(dll: Handle, name: *const c_char) -> Handle;
    fn FreeLibrary(dll: Handle) -> i32;
}

struct Library(Handle);

impl Drop for Library {
    fn drop(&mut self) {
        // SAFETY: Owns one successful LoadLibraryExW reference.
        unsafe { FreeLibrary(self.0) };
    }
}

macro_rules! api {
    ($(fn $name:ident($($arg:ty),*) -> $ret:ty;)+) => {
        #[allow(non_snake_case)]
        struct Api {
            $($name: unsafe extern "system" fn($($arg),*) -> $ret,)+
            _library: Library,
        }
        impl Api {
            fn load() -> Result<Self> {
                const LOAD_LIBRARY_SEARCH_SYSTEM32: u32 = 0x800;
                let name: Vec<u16> = "OpenCL.dll\0".encode_utf16().collect();
                // SAFETY: Constant terminated name, no file handle or ambient search path.
                let dll = unsafe { LoadLibraryExW(name.as_ptr(), null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32) };
                if dll.is_null() {
                    return Err("system OpenCL unavailable".into());
                }
                let library = Library(dll);
                Ok(Self {
                    $($name: {
                        let name = concat!(stringify!($name), "\0");
                        // SAFETY: The terminated symbol and its ABI are paired in the list below.
                        let p = unsafe { GetProcAddress(dll, name.as_ptr().cast()) };
                        if p.is_null() {
                            return Err(concat!("missing ", stringify!($name)).into());
                        }
                        unsafe { std::mem::transmute::<Handle, unsafe extern "system" fn($($arg),*) -> $ret>(p) }
                    },)+
                    _library: library,
                })
            }
        }
    };
}

api! {
    fn clGetPlatformIDs(u32, *mut Handle, *mut u32) -> i32;
    fn clGetDeviceIDs(Handle, u64, u32, *mut Handle, *mut u32) -> i32;
    fn clGetDeviceInfo(Handle, u32, usize, Handle, *mut usize) -> i32;
    fn clCreateContext(*const isize, u32, *const Handle, ContextNotify, Handle, *mut i32) -> Handle;
    fn clCreateCommandQueue(Handle, Handle, u64, *mut i32) -> Handle;
    fn clCreateProgramWithSource(Handle, u32, *const *const c_char, *const usize, *mut i32) -> Handle;
    fn clBuildProgram(Handle, u32, *const Handle, *const c_char, ProgramNotify, Handle) -> i32;
    fn clCreateKernel(Handle, *const c_char, *mut i32) -> Handle;
    fn clCreateBuffer(Handle, u64, usize, Handle, *mut i32) -> Handle;
    fn clSetKernelArg(Handle, u32, usize, *const c_void) -> i32;
    fn clEnqueueWriteBuffer(Handle, Handle, u32, usize, usize, *const c_void, u32, *const Handle, *mut Handle) -> i32;
    fn clEnqueueNDRangeKernel(Handle, Handle, u32, *const usize, *const usize, *const usize, u32, *const Handle, *mut Handle) -> i32;
    fn clFinish(Handle) -> i32;
    fn clEnqueueReadBuffer(Handle, Handle, u32, usize, usize, Handle, u32, *const Handle, *mut Handle) -> i32;
    fn clReleaseMemObject(Handle) -> i32;
    fn clReleaseKernel(Handle) -> i32;
    fn clReleaseProgram(Handle) -> i32;
    fn clReleaseCommandQueue(Handle) -> i32;
    fn clReleaseContext(Handle) -> i32;
}

fn check(step: &str, status: i32) -> Result<()> {
    if status != 0 {
        return Err(format!("{step} failed ({status})").into());
    }
    Ok(())
}

// Each object borrows the API so the loader outlives even error-path releases.
struct Object<'a>(Handle, Release, &'a Api);

impl Drop for Object<'_> {
    fn drop(&mut self) {
        // SAFETY: The creation sites below pair each owned handle with its release function.
        unsafe { (self.1)(self.0) };
    }
}

impl Api {
    fn own(&self, handle: Handle, status: i32, release: Release) -> Result<Object<'_>> {
        check("create OpenCL object", status)?;
        if handle.is_null() {
            return Err("null OpenCL object".into());
        }
        Ok(Object(handle, release, self))
    }

    fn device(&self) -> Result<(Handle, u32)> {
        const GPU: u64 = 1 << 2;
        const NO_DEVICE: i32 = -1;
        const VENDOR: u32 = 0x1001;
        const NAME: u32 = 0x102b;
        const PCI_BUS_NV: u32 = 0x4008;
        let mut selected = None;
        let mut platforms = [null_mut(); 16];
        let mut count = 0;

        // SAFETY: Each API receives a bounded array and its own capacity.
        // Reject over-reported counts before indexing. IDs are borrowed, not retained.
        unsafe {
            check(
                "platforms",
                (self.clGetPlatformIDs)(platforms.len() as u32, platforms.as_mut_ptr(), &mut count),
            )?;
            for &platform in platforms
                .get(..count as usize)
                .ok_or("too many platforms")?
            {
                let mut devices = [null_mut(); 16];
                let mut n = 0;
                let status = (self.clGetDeviceIDs)(
                    platform,
                    GPU,
                    devices.len() as u32,
                    devices.as_mut_ptr(),
                    &mut n,
                );
                if status == NO_DEVICE {
                    continue;
                }
                check("devices", status)?;
                for &id in devices.get(..n as usize).ok_or("too many devices")? {
                    let number = |key| -> Result<u32> {
                        let mut value = 0u32;
                        let mut length = 0;
                        check(
                            "device attribute",
                            (self.clGetDeviceInfo)(
                                id,
                                key,
                                4,
                                (&raw mut value).cast(),
                                &mut length,
                            ),
                        )?;
                        if length != 4 {
                            return Err("invalid device attribute".into());
                        }
                        Ok(value)
                    };
                    if number(VENDOR)? != 0x10de {
                        continue;
                    }
                    let mut name = [0u8; 128];
                    let mut len = 0;
                    check(
                        "device name",
                        (self.clGetDeviceInfo)(
                            id,
                            NAME,
                            name.len(),
                            name.as_mut_ptr().cast(),
                            &mut len,
                        ),
                    )?;
                    if name.get(..len) != Some(c"NVIDIA GeForce RTX 2060".to_bytes_with_nul()) {
                        continue;
                    }
                    let bus = number(PCI_BUS_NV)?;
                    if bus > 255 || selected.is_some() {
                        return Err("ambiguous GPU identity".into());
                    }
                    selected = Some((id, bus));
                }
            }
        }
        selected.ok_or_else(|| "RTX 2060 unavailable".into())
    }
}

impl Object<'_> {
    fn set<T>(&self, index: u32, value: &T) -> Result<()> {
        // SAFETY: Only u32 scalars and live buffer handles are passed. OpenCL copies each argument.
        check("set argument", unsafe {
            (self.2.clSetKernelArg)(
                self.0,
                index,
                size_of::<T>(),
                std::ptr::from_ref(value).cast(),
            )
        })
    }
}

pub(super) fn execute(
    req: &Request,
    a: &[u8],
    b: &[u8],
    out: &mut [u8],
    authorize: impl FnOnce(u32) -> Result<()>,
) -> Result<(u128, u128)> {
    const READ_ONLY: u64 = 1 << 2;
    const READ_WRITE: u64 = 1;
    const BLOCKING: u32 = 1;
    const SOURCE: &str = include_str!("kernels.cl");
    let cl = Api::load()?;
    let (device, bus) = cl.device()?;
    let options = if req.int8 {
        c"-DUSE_INT8=1"
    } else {
        c"-DUSE_INT8=0"
    };
    let global = if req.op >= 5 { req.m } else { req.m * req.n } as usize;
    let mut status = 0;

    // SAFETY: One device, explicit source length and synchronous build. Every
    // handle remains live through readback. Drop order reverses construction.
    unsafe {
        let context = cl.own(
            (cl.clCreateContext)(null(), 1, &device, None, null_mut(), &mut status),
            status,
            cl.clReleaseContext,
        )?;
        let queue = cl.own(
            (cl.clCreateCommandQueue)(context.0, device, 0, &mut status),
            status,
            cl.clReleaseCommandQueue,
        )?;
        let program = cl.own(
            (cl.clCreateProgramWithSource)(
                context.0,
                1,
                &SOURCE.as_ptr().cast(),
                &SOURCE.len(),
                &mut status,
            ),
            status,
            cl.clReleaseProgram,
        )?;
        check(
            "build",
            (cl.clBuildProgram)(program.0, 1, &device, options.as_ptr(), None, null_mut()),
        )?;
        let kernel = cl.own(
            (cl.clCreateKernel)(program.0, c"tensor".as_ptr(), &mut status),
            status,
            cl.clReleaseKernel,
        )?;
        let buffer = |flags, size| {
            let mut error = 0;
            cl.own(
                (cl.clCreateBuffer)(context.0, flags, size, null_mut(), &mut error),
                error,
                cl.clReleaseMemObject,
            )
        };
        let left = buffer(READ_ONLY, a.len())?;
        let right = if b.is_empty() {
            None
        } else {
            Some(buffer(READ_ONLY, b.len())?)
        };
        let output = buffer(READ_WRITE, out.len())?;
        kernel.set(0, &left.0)?;
        kernel.set(1, &right.as_ref().unwrap_or(&left).0)?;
        kernel.set(2, &output.0)?;
        kernel.set(3, &req.op)?;
        kernel.set(4, &req.n)?;
        kernel.set(5, &req.k)?;
        kernel.set(6, &req.scale_bits)?;

        let upload = |target: Handle, bytes: &[u8]| {
            check(
                "upload",
                (cl.clEnqueueWriteBuffer)(
                    queue.0,
                    target,
                    BLOCKING,
                    0,
                    bytes.len(),
                    bytes.as_ptr().cast(),
                    0,
                    null(),
                    null_mut(),
                ),
            )
        };
        authorize(bus)?;
        let start = Instant::now();
        upload(left.0, a)?;
        if let Some(input) = &right {
            upload(input.0, b)?;
        }
        let launch = Instant::now();
        check(
            "dispatch",
            (cl.clEnqueueNDRangeKernel)(
                queue.0,
                kernel.0,
                1,
                null(),
                &global,
                null(),
                0,
                null(),
                null_mut(),
            ),
        )?;
        check("finish", (cl.clFinish)(queue.0))?;
        let dispatch = launch.elapsed();
        check(
            "readback",
            (cl.clEnqueueReadBuffer)(
                queue.0,
                output.0,
                BLOCKING,
                0,
                out.len(),
                out.as_mut_ptr().cast(),
                0,
                null(),
                null_mut(),
            ),
        )?;
        Ok((dispatch.as_micros(), start.elapsed().as_micros()))
    }
}
