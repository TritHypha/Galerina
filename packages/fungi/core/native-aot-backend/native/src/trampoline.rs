// Minimal Verus-ready OS W^X trampoline boundary.
// Security invariants (designed for Verus verification; not yet Verus-proved):
//   PRE 1: code.len() > 0 && code.len() <= MAX_CODE_BYTES (65536)
//   PRE 2: No RWX pages are ever allocated; pages transition strictly RW -> RX -> RW -> FREE.
//   PRE 3: Zero writable raw pointers are passed to generated native code.
//          ABI is pure scalar registers: extern "C" fn(i64, i64, i64, i64, i64) -> i64.
//   PRE 4: No unwinding across FFI (crate built with panic = "abort", extern "C" ABI).
//   POST 1: Packed return word is decoded strictly into closed K3 {-1, 0, +1}, i32 value, and remaining fuel.
//   POST 2: Executable page is downgraded to RW, volatile-zeroed with SeqCst fence, and freed before return
//           on both normal and error paths (Windows and Unix).

use serde_json::{json, Value};

pub const MAX_CODE_BYTES: usize = 65_536;
pub const MAX_STACK_LIMIT_BYTES: usize = 1_048_576;
pub const K3_TAG_UNKNOWN: u64 = 0;
pub const K3_TAG_ALLOW: u64 = 1;
pub const K3_TAG_DENY: u64 = 3;

#[derive(Debug, Clone)]
pub struct TrampolineExecResult {
    pub k3_verdict: i32,
    pub value: i32,
    pub remaining_fuel: i64,
    pub fuel_used: i64,
    pub wx_enforced: bool,
    pub no_writable_guest_ptr: bool,
    pub no_unwind_across_ffi: bool,
}

#[inline]
pub fn unpack_k3_word(word: i64, initial_fuel: i64) -> TrampolineExecResult {
    let raw = word as u64;
    let value = (raw & 0xffff_ffff) as u32 as i32;
    let tag = (raw >> 32) & 0x3;
    let remaining_fuel = ((raw >> 34) & 0x3fff_ffff) as i64;
    let k3_verdict = match tag {
        K3_TAG_ALLOW => 1,
        K3_TAG_UNKNOWN => 0,
        K3_TAG_DENY => -1,
        _ => -1,
    };
    let fuel_used = if initial_fuel >= 0 && remaining_fuel <= initial_fuel {
        initial_fuel - remaining_fuel
    } else {
        0
    };
    TrampolineExecResult {
        k3_verdict,
        value: if k3_verdict == 1 { value } else { 0 },
        remaining_fuel,
        fuel_used,
        wx_enforced: true,
        no_writable_guest_ptr: true,
        no_unwind_across_ffi: true,
    }
}

#[cfg(windows)]
#[allow(unsafe_code)]
mod os_wx {
    use super::MAX_CODE_BYTES;
    use std::ffi::c_void;
    use std::sync::atomic::{compiler_fence, Ordering};

    const MEM_COMMIT: u32 = 0x1000;
    const MEM_RESERVE: u32 = 0x2000;
    const MEM_RELEASE: u32 = 0x8000;
    const PAGE_READWRITE: u32 = 0x04;
    const PAGE_EXECUTE_READ: u32 = 0x20;

    #[link(name = "kernel32")]
    extern "system" {
        fn VirtualAlloc(addr: *mut c_void, size: usize, alloc_type: u32, protect: u32) -> *mut c_void;
        fn VirtualProtect(addr: *mut c_void, size: usize, new_protect: u32, old_protect: *mut u32) -> i32;
        fn VirtualFree(addr: *mut c_void, size: usize, free_type: u32) -> i32;
        fn GetCurrentProcess() -> *mut c_void;
        fn FlushInstructionCache(process: *mut c_void, base: *const c_void, size: usize) -> i32;
    }

    pub fn execute_wx(
        code: &[u8],
        fuel: i64,
        a0: i64,
        a1: i64,
        a2: i64,
        a3: i64,
    ) -> Result<i64, String> {
        if code.is_empty() || code.len() > MAX_CODE_BYTES {
            return Err(format!("code size out of bounds: {}", code.len()));
        }
        let page_size = 4096usize;
        let alloc_size = ((code.len() + page_size - 1) / page_size) * page_size;

        // SAFETY: OS page allocation strictly starts as PAGE_READWRITE (never RWX).
        let ptr = unsafe {
            VirtualAlloc(
                std::ptr::null_mut(),
                alloc_size,
                MEM_COMMIT | MEM_RESERVE,
                PAGE_READWRITE,
            )
        };
        if ptr.is_null() {
            return Err("VirtualAlloc(PAGE_READWRITE) failed".to_string());
        }

        // SAFETY: ptr is valid, aligned, writable, and alloc_size >= code.len().
        unsafe {
            std::ptr::copy_nonoverlapping(code.as_ptr(), ptr as *mut u8, code.len());
        }

        let mut old_protect: u32 = 0;
        // SAFETY: W^X transition strictly RW -> RX before any execution.
        let prot_ok = unsafe {
            VirtualProtect(ptr, alloc_size, PAGE_EXECUTE_READ, &mut old_protect)
        };
        if prot_ok == 0 {
            unsafe {
                zeroize_and_free(ptr, alloc_size, false);
            }
            return Err("VirtualProtect(PAGE_EXECUTE_READ) failed".to_string());
        }

        unsafe {
            let proc_handle = GetCurrentProcess();
            let _ = FlushInstructionCache(proc_handle, ptr as *const c_void, alloc_size);
        }

        // SAFETY: Pure scalar register ABI; ZERO writable raw pointers passed to guest code.
        let entry: extern "C" fn(i64, i64, i64, i64, i64) -> i64 =
            unsafe { std::mem::transmute(ptr) };
        let packed_result = entry(fuel, a0, a1, a2, a3);

        // SAFETY: Transition RX -> RW, volatile-zeroize all bytes, then VirtualFree.
        unsafe {
            zeroize_and_free(ptr, alloc_size, true);
        }
        Ok(packed_result)
    }

    pub fn execute_wx_with_hostcall(
        code: &[u8],
        fuel: i64,
        a0: i64,
        a1: i64,
        a2: i64,
        a3: i64,
        hostcall_fn_addr: i64,
    ) -> Result<i64, String> {
        if code.is_empty() || code.len() > MAX_CODE_BYTES {
            return Err(format!("code size out of bounds: {}", code.len()));
        }
        if hostcall_fn_addr == 0 {
            return Err("null hostcall trampoline address".to_string());
        }
        let page_size = 4096usize;
        let alloc_size = ((code.len() + page_size - 1) / page_size) * page_size;
        let ptr = unsafe {
            VirtualAlloc(
                std::ptr::null_mut(),
                alloc_size,
                MEM_COMMIT | MEM_RESERVE,
                PAGE_READWRITE,
            )
        };
        if ptr.is_null() {
            return Err("VirtualAlloc(PAGE_READWRITE) failed".to_string());
        }
        unsafe {
            std::ptr::copy_nonoverlapping(code.as_ptr(), ptr as *mut u8, code.len());
        }
        let mut old_protect: u32 = 0;
        let prot_ok = unsafe {
            VirtualProtect(ptr, alloc_size, PAGE_EXECUTE_READ, &mut old_protect)
        };
        if prot_ok == 0 {
            unsafe { zeroize_and_free(ptr, alloc_size, false); }
            return Err("VirtualProtect(PAGE_EXECUTE_READ) failed".to_string());
        }
        unsafe {
            let proc_handle = GetCurrentProcess();
            let _ = FlushInstructionCache(proc_handle, ptr as *const c_void, alloc_size);
        }
        let entry: extern "C" fn(i64, i64, i64, i64, i64, i64) -> i64 =
            unsafe { std::mem::transmute(ptr) };
        let packed_result = entry(fuel, a0, a1, a2, a3, hostcall_fn_addr);
        unsafe { zeroize_and_free(ptr, alloc_size, true); }
        Ok(packed_result)
    }

    unsafe fn zeroize_and_free(ptr: *mut c_void, alloc_size: usize, need_rw: bool) {
        if need_rw {
            let mut old_protect: u32 = 0;
            let _ = VirtualProtect(ptr, alloc_size, PAGE_READWRITE, &mut old_protect);
        }
        let bytes = ptr as *mut u8;
        for i in 0..alloc_size {
            std::ptr::write_volatile(bytes.add(i), 0u8);
        }
        compiler_fence(Ordering::SeqCst);
        let _ = VirtualFree(ptr, 0, MEM_RELEASE);
    }
}

#[cfg(unix)]
#[allow(unsafe_code)]
mod os_wx {
    use super::MAX_CODE_BYTES;
    use std::ffi::c_void;
    use std::sync::atomic::{compiler_fence, Ordering};

    const PROT_READ: i32 = 1;
    const PROT_WRITE: i32 = 2;
    const PROT_EXEC: i32 = 4;
    const MAP_PRIVATE: i32 = 0x02;
    const MAP_ANONYMOUS: i32 = 0x20;

    extern "C" {
        fn mmap(addr: *mut c_void, len: usize, prot: i32, flags: i32, fd: i32, offset: isize) -> *mut c_void;
        fn mprotect(addr: *mut c_void, len: usize, prot: i32) -> i32;
        fn munmap(addr: *mut c_void, len: usize) -> i32;
    }

    unsafe fn zeroize_and_unmap(ptr: *mut c_void, alloc_size: usize, need_rw: bool) {
        if need_rw {
            let _ = mprotect(ptr, alloc_size, PROT_READ | PROT_WRITE);
        }
        let bytes = ptr as *mut u8;
        for i in 0..alloc_size {
            std::ptr::write_volatile(bytes.add(i), 0u8);
        }
        compiler_fence(Ordering::SeqCst);
        let _ = munmap(ptr, alloc_size);
    }

    pub fn execute_wx(
        code: &[u8],
        fuel: i64,
        a0: i64,
        a1: i64,
        a2: i64,
        a3: i64,
    ) -> Result<i64, String> {
        if code.is_empty() || code.len() > MAX_CODE_BYTES {
            return Err(format!("code size out of bounds: {}", code.len()));
        }
        let page_size = 4096usize;
        let alloc_size = ((code.len() + page_size - 1) / page_size) * page_size;
        let ptr = unsafe {
            mmap(
                std::ptr::null_mut(),
                alloc_size,
                PROT_READ | PROT_WRITE,
                MAP_PRIVATE | MAP_ANONYMOUS,
                -1,
                0,
            )
        };
        if ptr.is_null() || ptr as isize == -1 {
            return Err("mmap(RW) failed".to_string());
        }
        unsafe {
            std::ptr::copy_nonoverlapping(code.as_ptr(), ptr as *mut u8, code.len());
        }
        let rc = unsafe { mprotect(ptr, alloc_size, PROT_READ | PROT_EXEC) };
        if rc != 0 {
            unsafe {
                zeroize_and_unmap(ptr, alloc_size, false);
            }
            return Err("mprotect(RX) failed".to_string());
        }
        let entry: extern "C" fn(i64, i64, i64, i64, i64) -> i64 =
            unsafe { std::mem::transmute(ptr) };
        let packed_result = entry(fuel, a0, a1, a2, a3);
        unsafe {
            zeroize_and_unmap(ptr, alloc_size, true);
        }
        Ok(packed_result)
    }

    pub fn execute_wx_with_hostcall(
        code: &[u8],
        fuel: i64,
        a0: i64,
        a1: i64,
        a2: i64,
        a3: i64,
        hostcall_fn_addr: i64,
    ) -> Result<i64, String> {
        if code.is_empty() || code.len() > MAX_CODE_BYTES {
            return Err(format!("code size out of bounds: {}", code.len()));
        }
        if hostcall_fn_addr == 0 {
            return Err("null hostcall trampoline address".to_string());
        }
        let page_size = 4096usize;
        let alloc_size = ((code.len() + page_size - 1) / page_size) * page_size;
        let ptr = unsafe {
            mmap(std::ptr::null_mut(), alloc_size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0)
        };
        if ptr.is_null() || ptr as isize == -1 {
            return Err("mmap(RW) failed".to_string());
        }
        unsafe { std::ptr::copy_nonoverlapping(code.as_ptr(), ptr as *mut u8, code.len()); }
        let rc = unsafe { mprotect(ptr, alloc_size, PROT_READ | PROT_EXEC) };
        if rc != 0 {
            unsafe { zeroize_and_unmap(ptr, alloc_size, false); }
            return Err("mprotect(RX) failed".to_string());
        }
        let entry: extern "C" fn(i64, i64, i64, i64, i64, i64) -> i64 =
            unsafe { std::mem::transmute(ptr) };
        let packed_result = entry(fuel, a0, a1, a2, a3, hostcall_fn_addr);
        unsafe { zeroize_and_unmap(ptr, alloc_size, true); }
        Ok(packed_result)
    }
}

pub fn run_native_code_wx_with_hostcall(
    code: &[u8],
    fuel: i64,
    args: &[i32],
    hostcall_fn_addr: i64,
) -> Result<TrampolineExecResult, String> {
    if args.len() > 4 {
        return Err(format!("too many args: {}", args.len()));
    }
    let a0 = args.first().copied().unwrap_or(0) as i64;
    let a1 = args.get(1).copied().unwrap_or(0) as i64;
    let a2 = args.get(2).copied().unwrap_or(0) as i64;
    let a3 = args.get(3).copied().unwrap_or(0) as i64;
    let word = os_wx::execute_wx_with_hostcall(code, fuel, a0, a1, a2, a3, hostcall_fn_addr)?;
    Ok(unpack_k3_word(word, fuel))
}

pub fn run_native_code_wx(
    code: &[u8],
    fuel: i64,
    args: &[i32],
) -> Result<TrampolineExecResult, String> {
    if args.len() > 4 {
        return Err(format!("too many args: {}", args.len()));
    }
    let a0 = args.first().copied().unwrap_or(0) as i64;
    let a1 = args.get(1).copied().unwrap_or(0) as i64;
    let a2 = args.get(2).copied().unwrap_or(0) as i64;
    let a3 = args.get(3).copied().unwrap_or(0) as i64;
    let word = os_wx::execute_wx(code, fuel, a0, a1, a2, a3)?;
    Ok(unpack_k3_word(word, fuel))
}

impl TrampolineExecResult {
    pub fn to_json(&self) -> Value {
        json!({
            "k3_verdict": self.k3_verdict,
            "value": self.value,
            "remaining_fuel": self.remaining_fuel,
            "fuel_used": self.fuel_used,
            "wx_enforced": self.wx_enforced,
            "no_writable_guest_ptr": self.no_writable_guest_ptr,
            "no_unwind_across_ffi": self.no_unwind_across_ffi,
        })
    }
}
