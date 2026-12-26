//! Linux secret-memory storage for the native runtime boundary.
//!
//! This is an arena primitive, not a complete memory-security boundary. The
//! caller must still prevent post-admission `fork`, constrain every output
//! path, and ensure secret-bearing providers and crypto scratch use this
//! mapping. `memfd_secret` does not prevent a process that can read the mapping
//! from copying bytes elsewhere.

use std::fmt;
use std::marker::PhantomData;
use std::rc::Rc;

/// Maximum logical arena reservation accepted by this initial bounded API.
pub const MAX_SECRET_ARENA_BYTES: usize = 64 * 1024 * 1024;

/// Stable, indexed metadata for a host/runtime failure mode.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RuntimeErrorCode {
    pub code: &'static str,
    pub name: &'static str,
    pub severity: &'static str,
    pub message: &'static str,
}

pub const ERR_SECRET_ARENA_INVALID_LENGTH: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_INVALID_LENGTH",
    name: "SECRET_ARENA_INVALID_LENGTH",
    severity: "error",
    message: "Secret arena length is outside the supported bound.",
};
pub const ERR_SECRET_ARENA_UNSUPPORTED_PLATFORM: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_UNSUPPORTED_PLATFORM",
    name: "SECRET_ARENA_UNSUPPORTED_PLATFORM",
    severity: "error",
    message: "Secret arena is unavailable on this platform.",
};
pub const ERR_SECRET_ARENA_CREATE_REFUSED: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_CREATE_REFUSED",
    name: "SECRET_ARENA_CREATE_REFUSED",
    severity: "error",
    message: "Linux refused creation of the secret-memory object.",
};
pub const ERR_SECRET_ARENA_RESIZE_REFUSED: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_RESIZE_REFUSED",
    name: "SECRET_ARENA_RESIZE_REFUSED",
    severity: "error",
    message: "Linux refused sizing of the secret-memory object.",
};
pub const ERR_SECRET_ARENA_MAP_REFUSED: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_MAP_REFUSED",
    name: "SECRET_ARENA_MAP_REFUSED",
    severity: "error",
    message: "Linux refused mapping of the secret-memory object.",
};
pub const ERR_SECRET_ARENA_PAGE_SIZE_REFUSED: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_PAGE_SIZE_REFUSED",
    name: "SECRET_ARENA_PAGE_SIZE_REFUSED",
    severity: "error",
    message: "The host refused to report a valid memory page size.",
};
pub const ERR_SECRET_ARENA_NOT_ALLOCATED: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_NOT_ALLOCATED",
    name: "SECRET_ARENA_NOT_ALLOCATED",
    severity: "error",
    message: "Secret-memory pages must be allocated before access.",
};
pub const ERR_SECRET_ARENA_NOT_ACTIVE: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_NOT_ACTIVE",
    name: "SECRET_ARENA_NOT_ACTIVE",
    severity: "error",
    message: "The secret arena is no longer active.",
};
pub const ERR_SECRET_ARENA_CLEANUP_FAILED: RuntimeErrorCode = RuntimeErrorCode {
    code: "ERR_SECRET_ARENA_CLEANUP_FAILED",
    name: "SECRET_ARENA_CLEANUP_FAILED",
    severity: "error",
    message: "Secret-memory cleanup could not be proved complete.",
};

/// Total lifecycle state for one arena. No absent, null, or non-finite state
/// can be represented by this enum.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MemoryStatus {
    Reserved,
    Allocated,
    Retained,
    Cleaned,
    CleanupFailed,
}

/// Fail-closed errors for arena creation, access, and cleanup.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SecretArenaError {
    InvalidLength,
    UnsupportedPlatform,
    CreateRefused { os_errno: i32 },
    ResizeRefused,
    MapRefused,
    PageSizeRefused,
    NotAllocated,
    NotActive,
    CleanupFailed,
}

impl SecretArenaError {
    #[must_use]
    pub const fn runtime_code(&self) -> &'static RuntimeErrorCode {
        match self {
            Self::InvalidLength => &ERR_SECRET_ARENA_INVALID_LENGTH,
            Self::UnsupportedPlatform => &ERR_SECRET_ARENA_UNSUPPORTED_PLATFORM,
            Self::CreateRefused { .. } => &ERR_SECRET_ARENA_CREATE_REFUSED,
            Self::ResizeRefused => &ERR_SECRET_ARENA_RESIZE_REFUSED,
            Self::MapRefused => &ERR_SECRET_ARENA_MAP_REFUSED,
            Self::PageSizeRefused => &ERR_SECRET_ARENA_PAGE_SIZE_REFUSED,
            Self::NotAllocated => &ERR_SECRET_ARENA_NOT_ALLOCATED,
            Self::NotActive => &ERR_SECRET_ARENA_NOT_ACTIVE,
            Self::CleanupFailed => &ERR_SECRET_ARENA_CLEANUP_FAILED,
        }
    }
}

impl fmt::Display for SecretArenaError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        // Preserve the existing consumer-facing identifiers. Registered codes
        // are available separately through runtime_code().code.
        match self {
            Self::CreateRefused { os_errno } => {
                write!(formatter, "{}:{os_errno}", self.runtime_code().name)
            }
            _ => formatter.write_str(self.runtime_code().name),
        }
    }
}

impl std::error::Error for SecretArenaError {}

/// A non-cloneable, thread-bound owner of one bounded Linux secret mapping.
///
/// `reserved_bytes` is the exact logical request. `allocated_bytes` is the
/// page-rounded physical charge touched by this arena. These values exclude
/// the rest of the process and do not claim a process-wide memory total.
///
/// Plaintext access is crate-private so downstream callers cannot supply an
/// arbitrary callback that captures or copies the bytes out of this arena.
///
/// ```compile_fail
/// fn main() {
///     let mut arena = galerina_vok_authority::SecretArena::reserve(8).unwrap();
///     let _ = arena.with_bytes_mut(|bytes| bytes[0] = 1);
/// }
/// ```
pub struct SecretArena {
    reserved_bytes: usize,
    allocated_bytes: usize,
    status: MemoryStatus,
    cleanup_failure_observed: bool,
    #[cfg(all(
        target_os = "linux",
        target_pointer_width = "64",
        any(target_arch = "x86_64", target_arch = "aarch64")
    ))]
    mapping: Option<linux::SecretMapping>,
    // Keep the live mapping on one thread. This does not prevent fork; the
    // runtime supervisor must enforce its separate no-fork admission rule.
    _not_send_or_sync: PhantomData<Rc<()>>,
}

impl SecretArena {
    /// Create a `memfd_secret` mapping or refuse. There is no ordinary-memory
    /// fallback on Linux or other platforms.
    pub fn reserve(bytes: usize) -> Result<Self, SecretArenaError> {
        if bytes == 0 || bytes > MAX_SECRET_ARENA_BYTES {
            return Err(SecretArenaError::InvalidLength);
        }

        #[cfg(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        ))]
        {
            let mapping = linux::SecretMapping::reserve(bytes)?;
            Ok(Self {
                reserved_bytes: bytes,
                allocated_bytes: 0,
                status: MemoryStatus::Reserved,
                cleanup_failure_observed: false,
                mapping: Some(mapping),
                _not_send_or_sync: PhantomData,
            })
        }

        #[cfg(not(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        )))]
        {
            let _ = bytes;
            Err(SecretArenaError::UnsupportedPlatform)
        }
    }

    /// Fault every backing page into the secret mapping before admitting data.
    pub fn allocate_pages(&mut self) -> Result<(), SecretArenaError> {
        match self.status {
            MemoryStatus::Allocated | MemoryStatus::Retained => return Ok(()),
            MemoryStatus::Reserved => {}
            MemoryStatus::Cleaned | MemoryStatus::CleanupFailed => {
                return Err(SecretArenaError::NotActive)
            }
        }

        #[cfg(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        ))]
        {
            let mapping = self.mapping.as_ref().ok_or(SecretArenaError::NotActive)?;
            let page_size = linux::page_size()?;
            let page_count = self
                .reserved_bytes
                .checked_add(page_size - 1)
                .ok_or(SecretArenaError::InvalidLength)?
                / page_size;
            self.allocated_bytes = page_count
                .checked_mul(page_size)
                .ok_or(SecretArenaError::InvalidLength)?;
            // SAFETY: the mapping owns at least `reserved_bytes`; each offset
            // is within that range and one volatile write faults in each page.
            unsafe {
                for page in 0..page_count {
                    let offset = page * page_size;
                    std::ptr::write_volatile(mapping.address.as_ptr().add(offset), 0);
                }
                std::ptr::write_volatile(
                    mapping
                        .address
                        .as_ptr()
                        .add(self.reserved_bytes.saturating_sub(1)),
                    0,
                );
            }
            self.status = MemoryStatus::Allocated;
            Ok(())
        }

        #[cfg(not(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        )))]
        {
            Err(SecretArenaError::UnsupportedPlatform)
        }
    }

    /// Borrow the active bytes only for trusted in-crate synchronous work.
    /// Retention is conservatively charged for the full allocated arena after
    /// first use. Keep this crate-private: a public callback could copy bytes
    /// out or retain them through captured state.
    #[allow(dead_code)]
    pub(crate) fn with_bytes_mut<T>(
        &mut self,
        operation: impl FnOnce(&mut [u8]) -> T,
    ) -> Result<T, SecretArenaError> {
        if !matches!(
            self.status,
            MemoryStatus::Allocated | MemoryStatus::Retained
        ) {
            return Err(match self.status {
                MemoryStatus::Reserved => SecretArenaError::NotAllocated,
                MemoryStatus::Cleaned | MemoryStatus::CleanupFailed => SecretArenaError::NotActive,
                MemoryStatus::Allocated | MemoryStatus::Retained => SecretArenaError::NotActive,
            });
        }

        #[cfg(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        ))]
        {
            let outcome = {
                let mapping = self.mapping.as_ref().ok_or(SecretArenaError::NotActive)?;
                self.status = MemoryStatus::Retained;
                // SAFETY: the private mapping is live, exclusive through `&mut
                // self`, and exactly `reserved_bytes` long. The closure's result
                // type is independent of the slice borrow and cannot safely retain
                // a Rust reference into it.
                let bytes = unsafe {
                    std::slice::from_raw_parts_mut(mapping.address.as_ptr(), self.reserved_bytes)
                };
                std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| operation(bytes)))
            };
            match outcome {
                Ok(value) => Ok(value),
                Err(payload) => {
                    if self.cleanup().is_err() {
                        std::process::abort();
                    }
                    std::panic::resume_unwind(payload)
                }
            }
        }

        #[cfg(not(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        )))]
        {
            let _ = operation;
            Err(SecretArenaError::UnsupportedPlatform)
        }
    }

    /// Explicitly wipe, read back, unmap, and close the arena. Any failed step
    /// leaves `CleanupFailed` and the full reservation charged as unresolved.
    /// A later successful retry retires the bytes and releases their charge,
    /// but the first cleanup failure remains an operation-level refusal.
    pub fn cleanup(&mut self) -> Result<(), SecretArenaError> {
        if self.status == MemoryStatus::Cleaned {
            return if self.cleanup_failure_observed {
                Err(SecretArenaError::CleanupFailed)
            } else {
                Ok(())
            };
        }

        #[cfg(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        ))]
        {
            let Some(mapping) = self.mapping.as_mut() else {
                return self.record_cleanup_failure(SecretArenaError::CleanupFailed);
            };
            let cleanup = if self.allocated_bytes == 0 {
                mapping.unmap_close_unexposed(self.reserved_bytes)
            } else {
                mapping.wipe_verify_unmap_close(self.reserved_bytes)
            };
            match cleanup {
                Ok(()) => {
                    self.mapping = None;
                    self.record_cleanup_success()
                }
                Err(()) => self.record_cleanup_failure(SecretArenaError::CleanupFailed),
            }
        }

        #[cfg(not(all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        )))]
        {
            self.record_cleanup_failure(SecretArenaError::UnsupportedPlatform)
        }
    }

    fn record_cleanup_failure(&mut self, error: SecretArenaError) -> Result<(), SecretArenaError> {
        self.cleanup_failure_observed = true;
        self.status = MemoryStatus::CleanupFailed;
        Err(error)
    }

    #[cfg(any(
        test,
        all(
            target_os = "linux",
            target_pointer_width = "64",
            any(target_arch = "x86_64", target_arch = "aarch64")
        )
    ))]
    fn record_cleanup_success(&mut self) -> Result<(), SecretArenaError> {
        self.allocated_bytes = 0;
        self.status = MemoryStatus::Cleaned;
        if self.cleanup_failure_observed {
            Err(SecretArenaError::CleanupFailed)
        } else {
            Ok(())
        }
    }

    #[must_use]
    pub const fn status(&self) -> MemoryStatus {
        self.status
    }

    /// Exact logical reservation requested by this arena, not process RSS.
    #[must_use]
    pub const fn reserved_bytes(&self) -> usize {
        self.reserved_bytes
    }

    /// Page-rounded bytes physically touched by this arena, not process RSS.
    #[must_use]
    pub const fn allocated_bytes(&self) -> usize {
        self.allocated_bytes
    }

    /// Conservatively charge all touched pages after first secret access.
    #[must_use]
    pub const fn retained_bytes(&self) -> usize {
        match self.status {
            MemoryStatus::Retained | MemoryStatus::CleanupFailed => self.allocated_bytes,
            MemoryStatus::Reserved | MemoryStatus::Allocated | MemoryStatus::Cleaned => 0,
        }
    }

    /// Keep the reservation charged until wipe, read-back, unmap, and close all
    /// succeed. This is arena accounting only, not whole-process accounting.
    #[must_use]
    pub const fn unresolved_bytes(&self) -> usize {
        match self.status {
            MemoryStatus::Cleaned => 0,
            MemoryStatus::Reserved
            | MemoryStatus::Allocated
            | MemoryStatus::Retained
            | MemoryStatus::CleanupFailed => self.reserved_bytes,
        }
    }

    /// Whether any cleanup attempt for this arena failed, even if a later
    /// retry successfully retired the mapping. This is operation history, not
    /// a claim that bytes remain in memory.
    #[must_use]
    pub const fn cleanup_failure_observed(&self) -> bool {
        self.cleanup_failure_observed
    }
}

impl fmt::Debug for SecretArena {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("SecretArena")
            .field("reserved_bytes", &self.reserved_bytes)
            .field("allocated_bytes", &self.allocated_bytes)
            .field("retained_bytes", &self.retained_bytes())
            .field("unresolved_bytes", &self.unresolved_bytes())
            .field("status", &self.status)
            .field("cleanup_failure_observed", &self.cleanup_failure_observed)
            .field("contents", &"REDACTED")
            .finish()
    }
}

impl Drop for SecretArena {
    fn drop(&mut self) {
        if self.status != MemoryStatus::Cleaned {
            let _ = self.cleanup();
        }
        if self.status != MemoryStatus::Cleaned {
            // Continuing after cleanup cannot be proved would silently abandon
            // secret storage. The owning runtime must also prohibit fork while
            // any secret arena is active.
            std::process::abort();
        }
    }
}

/// Process-wide accounting for secret arenas. The kernel's locked-memory
/// counter is not relied upon: some kernels admit a second mapping without
/// reporting any locked bytes.
#[cfg(any(
    test,
    all(
        target_os = "linux",
        target_pointer_width = "64",
        any(target_arch = "x86_64", target_arch = "aarch64")
    )
))]
mod reservation_budget {
    use super::{SecretArenaError, MAX_SECRET_ARENA_BYTES};
    use std::sync::Mutex;

    pub(super) struct Budget {
        pub(super) charged: Mutex<usize>,
    }

    pub(super) fn rounded_charge(length: usize, page: usize) -> Result<usize, SecretArenaError> {
        if length == 0 || length > MAX_SECRET_ARENA_BYTES {
            return Err(SecretArenaError::InvalidLength);
        }
        if page == 0 {
            return Err(SecretArenaError::PageSizeRefused);
        }
        let pages = length / page + usize::from(length % page != 0);
        pages
            .checked_mul(page)
            .ok_or(SecretArenaError::InvalidLength)
    }

    pub(super) fn parse_limit(text: &str) -> Result<usize, SecretArenaError> {
        let mut found = None;
        for line in text.lines() {
            if let Some(rest) = line.strip_prefix("Max locked memory") {
                if !rest.starts_with(char::is_whitespace) || found.is_some() {
                    return Err(SecretArenaError::MapRefused);
                }
                let fields: Vec<_> = rest.split_whitespace().collect();
                if fields.len() != 3 || fields[2] != "bytes" {
                    return Err(SecretArenaError::MapRefused);
                }
                let parse = |value: &str| -> Result<u64, SecretArenaError> {
                    if value == "unlimited" {
                        return Ok(u64::MAX);
                    }
                    if value.is_empty() || !value.bytes().all(|b| b.is_ascii_digit()) {
                        return Err(SecretArenaError::MapRefused);
                    }
                    value.parse::<u64>().map_err(|_| SecretArenaError::MapRefused)
                };
                let soft = parse(fields[0])?;
                let hard = parse(fields[1])?;
                if soft > hard {
                    return Err(SecretArenaError::MapRefused);
                }
                found = Some(usize::try_from(soft).unwrap_or(usize::MAX).min(MAX_SECRET_ARENA_BYTES));
            }
        }
        found.ok_or(SecretArenaError::MapRefused)
    }

    impl Budget {
        pub(super) const fn new() -> Self {
            Self {
                charged: Mutex::new(0),
            }
        }

        pub(super) fn charge(&self, bytes: usize, limit: usize) -> Result<(), SecretArenaError> {
            let mut charged = self
                .charged
                .lock()
                .map_err(|_| SecretArenaError::MapRefused)?;
            if bytes == 0 {
                return Err(SecretArenaError::MapRefused);
            }
            let next = charged
                .checked_add(bytes)
                .ok_or(SecretArenaError::MapRefused)?;
            if next > limit.min(MAX_SECRET_ARENA_BYTES) {
                return Err(SecretArenaError::MapRefused);
            }
            *charged = next;
            Ok(())
        }

        pub(super) fn refund(&self, bytes: usize) -> Result<(), ()> {
            let mut charged = self.charged.lock().map_err(|_| ())?;
            if bytes == 0 {
                return Err(());
            }
            let next = charged.checked_sub(bytes).ok_or(())?;
            *charged = next;
            Ok(())
        }
    }

    pub(super) static PROCESS: Budget = Budget::new();
}

#[cfg(all(
    target_os = "linux",
    target_pointer_width = "64",
    any(target_arch = "x86_64", target_arch = "aarch64")
))]
mod linux {
    use super::SecretArenaError;
    use std::ffi::{c_int, c_long, c_void};
    use std::ptr::NonNull;

    const SYS_MEMFD_SECRET: c_long = 447;
    const O_CLOEXEC: u32 = 0x0008_0000;
    const PROT_READ: c_int = 0x1;
    const PROT_WRITE: c_int = 0x2;
    const MAP_SHARED: c_int = 0x01;
    const SC_PAGESIZE: c_int = 30;

    extern "C" {
        fn syscall(number: c_long, ...) -> c_long;
        fn ftruncate(fd: c_int, length: c_long) -> c_int;
        fn mmap(
            address: *mut c_void,
            length: usize,
            protection: c_int,
            flags: c_int,
            fd: c_int,
            offset: isize,
        ) -> *mut c_void;
        fn munmap(address: *mut c_void, length: usize) -> c_int;
        fn close(fd: c_int) -> c_int;
        fn sysconf(name: c_int) -> c_long;
    }

    pub(crate) struct SecretMapping {
        pub(crate) address: NonNull<u8>,
        length: usize,
        fd: c_int,
        close_failed: bool,
        charge: usize,
    }

    impl SecretMapping {
        pub(crate) fn reserve(length: usize) -> Result<Self, SecretArenaError> {
            let charge = super::reservation_budget::rounded_charge(length, page_size()?)?;
            let limits = std::fs::read_to_string("/proc/self/limits")
                .map_err(|_| SecretArenaError::MapRefused)?;
            let limit = super::reservation_budget::parse_limit(&limits)?;
            super::reservation_budget::PROCESS.charge(charge, limit)?;
            match Self::reserve_mapping(length, charge) {
                Ok(mapping) => Ok(mapping),
                Err(error) => {
                    // A failed constructor aborts if it cannot close its own
                    // descriptor, so its mapping is no longer retained here.
                    if super::reservation_budget::PROCESS.refund(charge).is_err() {
                        std::process::abort();
                    }
                    Err(error)
                }
            }
        }

        fn reserve_mapping(length: usize, charge: usize) -> Result<Self, SecretArenaError> {
            // SAFETY: Linux syscall 447 is memfd_secret on the two supported
            // 64-bit ABIs; O_CLOEXEC requests close-on-exec and takes no pointers.
            let fd = unsafe { syscall(SYS_MEMFD_SECRET, O_CLOEXEC) };
            if fd < 0 {
                let os_errno = std::io::Error::last_os_error().raw_os_error().unwrap_or(-1);
                return Err(SecretArenaError::CreateRefused { os_errno });
            }
            if fd > c_int::MAX as c_long {
                return Err(SecretArenaError::CreateRefused { os_errno: -1 });
            }
            let fd = fd as c_int;

            // SAFETY: fd is the fresh descriptor from memfd_secret; length is
            // nonzero and bounded by the public constructor.
            if unsafe { ftruncate(fd, length as c_long) } != 0 {
                close_or_abort(fd);
                return Err(SecretArenaError::ResizeRefused);
            }

            // SAFETY: arguments map exactly the bounded secret file as shared,
            // readable and writable memory. No caller-supplied address exists.
            let raw = unsafe {
                mmap(
                    std::ptr::null_mut(),
                    length,
                    PROT_READ | PROT_WRITE,
                    MAP_SHARED,
                    fd,
                    0,
                )
            };
            if raw as isize == -1 {
                close_or_abort(fd);
                return Err(SecretArenaError::MapRefused);
            }
            let Some(address) = NonNull::new(raw.cast::<u8>()) else {
                // SAFETY: a null address is rejected; unmap the exact requested
                // length before releasing the fresh descriptor.
                if unsafe { munmap(raw, length) } != 0 {
                    std::process::abort();
                }
                close_or_abort(fd);
                return Err(SecretArenaError::MapRefused);
            };

            Ok(Self {
                address,
                length,
                fd,
                close_failed: false,
                charge,
            })
        }

        pub(crate) fn unmap_close_unexposed(&mut self, length: usize) -> Result<(), ()> {
            if self.close_failed || length != self.length {
                return Err(());
            }

            self.unmap_close()
        }

        pub(crate) fn wipe_verify_unmap_close(&mut self, length: usize) -> Result<(), ()> {
            self.wipe_verify_unmap_close_inner(length, |_| {})
        }

        #[cfg(test)]
        pub(crate) fn wipe_verify_unmap_close_observing(
            &mut self,
            length: usize,
            observe_before_unmap: impl FnOnce(&[u8]),
        ) -> Result<(), ()> {
            self.wipe_verify_unmap_close_inner(length, observe_before_unmap)
        }

        fn wipe_verify_unmap_close_inner(
            &mut self,
            length: usize,
            observe_before_unmap: impl FnOnce(&[u8]),
        ) -> Result<(), ()> {
            if self.close_failed || length != self.length {
                return Err(());
            }

            self.wipe_and_verify()?;

            // SAFETY: the live mapping remains owned at this point; unmap_close
            // has not run, and the exact full mapping was just read back as zero.
            let wiped = unsafe {
                std::slice::from_raw_parts(self.address.as_ptr(), self.length)
            };
            observe_before_unmap(wiped);
            self.unmap_close()
        }

        fn wipe_and_verify(&self) -> Result<(), ()> {
            // MEM-R24: the zero-then-read-back loop lives in secret_wipe so it
            // runs in CI on every host; this mapping is one caller of it.
            // SAFETY: the mapping is live and owns exactly `self.length` bytes;
            // no reference into it exists while the region is alive.
            let mut region = unsafe {
                crate::secret_wipe::VolatileRegion::new(self.address, self.length)
            };
            crate::secret_wipe::wipe_then_verify(&mut region).map_err(|_| ())
        }

        fn unmap_close(&mut self) -> Result<(), ()> {
            // SAFETY: this object owns this exact live mapping and length.
            if unsafe { munmap(self.address.as_ptr().cast::<c_void>(), self.length) } != 0 {
                return Err(());
            }
            self.address = NonNull::dangling();
            self.length = 0;

            let fd = self.fd;
            self.fd = -1;
            // On Linux close errors do not make a retry safe: the descriptor
            // may already have been released and reused. Preserve an explicit
            // unresolved state rather than risk closing another owner's fd.
            if fd >= 0 && unsafe { close(fd) } != 0 {
                self.close_failed = true;
                return Err(());
            }
            super::reservation_budget::PROCESS.refund(self.charge)?;
            self.charge = 0;
            Ok(())
        }
    }

    pub(crate) fn page_size() -> Result<usize, SecretArenaError> {
        // SAFETY: sysconf reads one process-wide constant and takes no pointers.
        let value = unsafe { sysconf(SC_PAGESIZE) };
        usize::try_from(value)
            .ok()
            .filter(|size| *size > 0)
            .ok_or(SecretArenaError::PageSizeRefused)
    }

    fn close_or_abort(fd: c_int) {
        // SAFETY: fd is the descriptor owned by the failed constructor path.
        if unsafe { close(fd) } != 0 {
            std::process::abort();
        }
    }

    #[cfg(test)]
    mod cleanup_observation_tests {
        use super::SecretMapping;

        #[test]
        #[ignore = "requires a memfd_secret-enabled 64-bit Linux kernel; run explicitly on the target"]
        fn cleanup_observes_zero_bytes_before_unmapping_the_real_mapping() {
            const LENGTH: usize = 4097;
            let mut mapping = SecretMapping::reserve(LENGTH).expect("supported Linux secretmem");

            // SAFETY: this test exclusively owns the fresh mapping and uses its exact length.
            let bytes = unsafe {
                std::slice::from_raw_parts_mut(mapping.address.as_ptr(), mapping.length)
            };
            bytes.fill(0xA5);

            let mut observed_wiped_before_unmap = false;
            mapping
                .wipe_verify_unmap_close_observing(LENGTH, |before_unmap| {
                    observed_wiped_before_unmap = before_unmap.iter().all(|byte| *byte == 0);
                })
                .expect("wipe, read-back, unmap, and close must succeed");

            assert!(
                observed_wiped_before_unmap,
                "cleanup must expose zeroed bytes to the test observer before unmapping"
            );
        }
    }
}

#[cfg(test)]
mod cleanup_history_tests {
    use super::*;

    fn retained_arena() -> SecretArena {
        SecretArena {
            reserved_bytes: 8,
            allocated_bytes: 4096,
            status: MemoryStatus::Retained,
            cleanup_failure_observed: false,
            #[cfg(all(
                target_os = "linux",
                target_pointer_width = "64",
                any(target_arch = "x86_64", target_arch = "aarch64")
            ))]
            mapping: None,
            _not_send_or_sync: PhantomData,
        }
    }

    #[test]
    fn successful_retry_retires_bytes_but_keeps_cleanup_refusal_sticky() {
        let mut arena = retained_arena();

        assert_eq!(
            arena.record_cleanup_failure(SecretArenaError::CleanupFailed),
            Err(SecretArenaError::CleanupFailed)
        );
        assert_eq!(arena.status(), MemoryStatus::CleanupFailed);
        assert_eq!(arena.unresolved_bytes(), 8);

        assert_eq!(
            arena.record_cleanup_success(),
            Err(SecretArenaError::CleanupFailed)
        );
        assert_eq!(arena.status(), MemoryStatus::Cleaned);
        assert_eq!(arena.allocated_bytes(), 0);
        assert_eq!(arena.unresolved_bytes(), 0);
        assert!(arena.cleanup_failure_observed());
        assert_eq!(arena.cleanup(), Err(SecretArenaError::CleanupFailed));
    }

    #[test]
    fn cleanup_failure_keeps_the_specific_initial_platform_refusal() {
        let mut arena = retained_arena();

        assert_eq!(
            arena.record_cleanup_failure(SecretArenaError::UnsupportedPlatform),
            Err(SecretArenaError::UnsupportedPlatform)
        );
        assert_eq!(arena.status(), MemoryStatus::CleanupFailed);
        assert_eq!(arena.unresolved_bytes(), 8);
        assert!(arena.cleanup_failure_observed());
        assert_eq!(
            arena.record_cleanup_success(),
            Err(SecretArenaError::CleanupFailed)
        );
    }
}

#[cfg(test)]
mod reservation_budget_tests {
    use super::reservation_budget::{parse_limit, rounded_charge, Budget};
    use super::{SecretArenaError, MAX_SECRET_ARENA_BYTES};
    use std::sync::{Arc, Barrier};

    #[test]
    fn reservation_charges_are_page_rounded_and_bounded() {
        assert_eq!(rounded_charge(1, 4096), Ok(4096));
        assert_eq!(rounded_charge(4096, 4096), Ok(4096));
        assert_eq!(rounded_charge(4097, 4096), Ok(8192));
        assert_eq!(rounded_charge(MAX_SECRET_ARENA_BYTES, 4096), Ok(MAX_SECRET_ARENA_BYTES));
        assert_eq!(rounded_charge(0, 4096), Err(SecretArenaError::InvalidLength));
        assert_eq!(rounded_charge(MAX_SECRET_ARENA_BYTES + 1, 4096), Err(SecretArenaError::InvalidLength));
        assert_eq!(rounded_charge(1, 0), Err(SecretArenaError::PageSizeRefused));
    }

    #[test]
    fn reservation_limits_fail_closed_on_missing_or_malformed_evidence() {
        assert_eq!(parse_limit("Max locked memory         8192  16384 bytes\n"), Ok(8192));
        assert_eq!(parse_limit("Max locked memory unlimited unlimited bytes\n"), Ok(MAX_SECRET_ARENA_BYTES));
        assert_eq!(parse_limit("Max locked memory 134217728 134217728 bytes\n"), Ok(MAX_SECRET_ARENA_BYTES));
        assert_eq!(parse_limit("Max locked memory 0 0 bytes\n"), Ok(0));
        for bad in [
            "",
            "Max locked memory 1 bytes",
            "Max locked memory -1 8 bytes",
            "Max locked memory 9 8 bytes",
            "Max locked memory 1 8 pages",
            "Max locked memory 1 8 bytes\nMax locked memory 1 8 bytes",
            "Max locked memory 999999999999999999999 8 bytes",
        ] {
            assert_eq!(parse_limit(bad), Err(SecretArenaError::MapRefused), "{bad}");
        }
    }

    #[test]
    fn reservation_budget_retains_charges_until_refund_and_refuses_excess() {
        let budget = Budget::new();
        assert_eq!(budget.charge(8192, 12288), Ok(()));
        assert_eq!(budget.charge(8192, 12288), Err(SecretArenaError::MapRefused));
        assert_eq!(budget.charge(4096, 12288), Ok(()));
        assert_eq!(budget.charge(1, 12288), Err(SecretArenaError::MapRefused));
        assert_eq!(budget.refund(12289), Err(()));
        assert_eq!(budget.refund(0), Err(()));
        assert_eq!(budget.charge(4096, 8192), Err(SecretArenaError::MapRefused));
        assert_eq!(budget.refund(8192), Ok(()));
        assert_eq!(budget.charge(8192, 12288), Ok(()));
        assert_eq!(budget.refund(12288), Ok(()));
        assert_eq!(budget.charge(MAX_SECRET_ARENA_BYTES, usize::MAX), Ok(()));
        assert_eq!(budget.charge(1, usize::MAX), Err(SecretArenaError::MapRefused));
        assert_eq!(budget.charge(usize::MAX, usize::MAX), Err(SecretArenaError::MapRefused));
        assert_eq!(budget.refund(MAX_SECRET_ARENA_BYTES), Ok(()));
    }

    #[test]
    fn concurrent_reservations_admit_only_one_full_arena() {
        let budget = Arc::new(Budget::new());
        let start = Arc::new(Barrier::new(8));
        let workers: Vec<_> = (0..8)
            .map(|_| {
                let budget = Arc::clone(&budget);
                let start = Arc::clone(&start);
                std::thread::spawn(move || {
                    start.wait();
                    budget.charge(MAX_SECRET_ARENA_BYTES, MAX_SECRET_ARENA_BYTES).is_ok()
                })
            })
            .collect();
        let admitted = workers
            .into_iter()
            .map(|worker| usize::from(worker.join().expect("reservation worker")))
            .sum::<usize>();
        assert_eq!(admitted, 1);
        assert_eq!(budget.refund(MAX_SECRET_ARENA_BYTES), Ok(()));
    }

    #[test]
    fn poisoned_reservation_budget_refuses_new_charges_and_refunds() {
        let budget = Arc::new(Budget::new());
        assert_eq!(budget.charge(4096, 8192), Ok(()));
        let other = Arc::clone(&budget);
        let result = std::thread::spawn(move || {
            let _guard = other.charged.lock().expect("lock budget");
            panic!("poison reservation budget");
        })
        .join();
        assert!(result.is_err());
        assert_eq!(budget.charge(4096, 8192), Err(SecretArenaError::MapRefused));
        assert_eq!(budget.refund(4096), Err(()));
    }
}
