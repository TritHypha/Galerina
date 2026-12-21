// Load an OS-managed driver by an internal DLL name. Never search the project or PATH.
use std::ffi::{c_char, c_void};
use std::ptr::null_mut;
pub type Handle = *mut c_void;
#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryExW(name: *const u16, file: Handle, flags: u32) -> Handle;
    fn GetModuleHandleW(name: *const u16) -> Handle;
    fn GetProcAddress(module: Handle, name: *const c_char) -> Handle;
}

pub fn library(name: &str) -> Option<Handle> {
    let wide: Vec<_> = name.encode_utf16().chain([0]).collect();
    // SAFETY: argument stays live for this call. Module retained for process lifetime.
    let h = unsafe { LoadLibraryExW(wide.as_ptr(), null_mut(), 0x800) };
    (!h.is_null()).then_some(h)
}

pub unsafe fn symbol(h: Handle, name: &[u8]) -> Option<Handle> {
    // SAFETY: internal static, NUL-terminated names, null module identifies Node.
    let h = if h.is_null() {
        unsafe { GetModuleHandleW(std::ptr::null()) }
    } else {
        h
    };
    if h.is_null() {
        return None;
    }
    let p = unsafe { GetProcAddress(h, name.as_ptr().cast()) };
    (!p.is_null()).then_some(p)
}

macro_rules! resolve {
    ($h:expr,$name:literal,$kind:ty) => {{
        // SAFETY: the named function's ABI is provided at each binding site.
        let p = unsafe { crate::system::symbol($h, concat!($name, "\0").as_bytes()) }?;
        unsafe { std::mem::transmute::<crate::system::Handle, $kind>(p) }
    }};
}
pub(crate) use resolve;
