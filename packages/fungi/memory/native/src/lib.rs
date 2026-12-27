#![forbid(unsafe_code)]

//! Phase 3 Memory (Slice 99): Minimal Single Memory Owner (zero external crates).
//!
//! Security invariants enforced independently of any host or WASM runtime:
//! 1. Private handle table: callers only receive opaque 64-bit handle IDs and never
//!    access the internal BTreeMap or backing byte buffers.
//! 2. Non-wrapping 64-bit monotonic handles: starts at 1, advances via checked_add(1),
//!    and refuses issuance (-1 DENY) once max_handle_id (default u64::MAX) is exhausted.
//! 3. Per-use caller grant enforcement (RD-3579): every alloc/read/write/free checks
//!    a fresh CallerGrant (caller_id, perm_mask, grant_epoch, fresh, revoked, effect_auth,
//!    evidence). Zero cached authorization.
//! 4. Checked bounds on every read/write (len >= 1, checked_add, <= alloc_len).
//! 5. Stale, forged, cross-epoch, quarantined, and freed handles are refused (-1 DENY).
//! 6. Verified memory erasure on free (M05): zero-fill + SeqCst compiler_fence +
//!    black_box + explicit read-back verification before transitioning to FREED_SCRUBBED.

use std::collections::BTreeMap;
use std::hint::black_box;
use std::sync::atomic::{compiler_fence, Ordering};

pub const PERM_READ: u8 = 1;
pub const PERM_WRITE: u8 = 2;
pub const PERM_FREE: u8 = 4;
pub const PERM_SCRUB_ON_FREE: u8 = 8;
pub const PERM_VALID_MAX: u8 = 15;

pub const STATE_UNALLOCATED: u8 = 0;
pub const STATE_LIVE: u8 = 1;
pub const STATE_FREED_SCRUBBED: u8 = 2;
pub const STATE_QUARANTINED: u8 = 3;

pub const K3_ALLOW: i8 = 1;
pub const K3_UNKNOWN: i8 = 0;
pub const K3_DENY: i8 = -1;

pub const DEFAULT_MAX_ALLOC_BYTES: usize = 1_048_576;
pub const DEFAULT_MAX_SLOTS: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CallerGrant {
    pub caller_id: u64,
    pub perm_mask: u8,
    pub grant_epoch: u64,
    pub fresh: bool,
    pub revoked: bool,
    pub effect_auth: i8,
    pub evidence: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OwnerOutcome {
    pub k3: i8,
    pub reason: &'static str,
    pub handle_id: Option<u64>,
    pub handle_epoch: Option<u64>,
    pub data: Vec<u8>,
    pub written_bytes: usize,
    pub erased_bytes: usize,
    pub erase_verified: bool,
}

impl OwnerOutcome {
    fn deny(reason: &'static str) -> Self {
        Self {
            k3: K3_DENY,
            reason,
            handle_id: None,
            handle_epoch: None,
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    fn unknown(reason: &'static str) -> Self {
        Self {
            k3: K3_UNKNOWN,
            reason,
            handle_id: None,
            handle_epoch: None,
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OwnerStats {
    pub owner_epoch: u64,
    pub live_slots: usize,
    pub max_slots: usize,
    pub max_alloc_bytes: usize,
    pub exhausted: bool,
    pub handle_table_private: bool,
}

struct Slot {
    owner_caller_id: u64,
    owner_epoch: u64,
    state: u8,
    alloc_len: usize,
    bytes: Vec<u8>,
}

/// Single memory owner with a strictly private handle table.
pub struct MemoryOwner {
    owner_epoch: u64,
    next_handle_id: u64,
    max_handle_id: u64,
    exhausted: bool,
    max_alloc_bytes: usize,
    max_slots: usize,
    live_slots: usize,
    slots: BTreeMap<u64, Slot>,
}

fn scrub_and_verify(buf: &mut [u8]) -> bool {
    for b in buf.iter_mut() {
        *b = 0u8;
    }
    compiler_fence(Ordering::SeqCst);
    let inspected = black_box(&*buf);
    let mut acc: u8 = 0;
    for &b in inspected.iter() {
        acc |= b;
    }
    compiler_fence(Ordering::SeqCst);
    acc == 0
}

impl MemoryOwner {
    pub fn new(owner_epoch: u64, max_alloc_bytes: usize, max_slots: usize) -> Option<Self> {
        Self::with_handle_bounds(owner_epoch, 1, u64::MAX, max_alloc_bytes, max_slots)
    }

    pub fn with_handle_bounds(
        owner_epoch: u64,
        initial_handle_id: u64,
        max_handle_id: u64,
        max_alloc_bytes: usize,
        max_slots: usize,
    ) -> Option<Self> {
        if owner_epoch < 1 || initial_handle_id < 1 || initial_handle_id > max_handle_id {
            return None;
        }
        if max_alloc_bytes < 1 || max_alloc_bytes > 67_108_864 || max_slots < 1 || max_slots > 4096 {
            return None;
        }
        Some(Self {
            owner_epoch,
            next_handle_id: initial_handle_id,
            max_handle_id,
            exhausted: false,
            max_alloc_bytes,
            max_slots,
            live_slots: 0,
            slots: BTreeMap::new(),
        })
    }

    pub fn stats(&self) -> OwnerStats {
        OwnerStats {
            owner_epoch: self.owner_epoch,
            live_slots: self.live_slots,
            max_slots: self.max_slots,
            max_alloc_bytes: self.max_alloc_bytes,
            exhausted: self.exhausted,
            handle_table_private: true,
        }
    }

    fn verify_grant(
        &self,
        expected_owner_caller: Option<u64>,
        required_perm_bit: u8,
        grant: &CallerGrant,
    ) -> (i8, &'static str) {
        if !grant.evidence {
            return (K3_UNKNOWN, "GRANT_EVIDENCE_MISSING");
        }
        if grant.revoked {
            return (K3_DENY, "GRANT_REVOKED");
        }
        if grant.caller_id < 1 {
            return (K3_DENY, "CALLER_ID_INVALID");
        }
        if let Some(owner_id) = expected_owner_caller {
            if grant.caller_id != owner_id {
                return (K3_DENY, "CALLER_OWNER_MISMATCH");
            }
        }
        if grant.grant_epoch != self.owner_epoch {
            return (K3_DENY, "GRANT_EPOCH_MISMATCH");
        }
        if grant.perm_mask < 1 || grant.perm_mask > PERM_VALID_MAX {
            return (K3_DENY, "PERM_MASK_INVALID");
        }
        if required_perm_bit != 0 && (grant.perm_mask & required_perm_bit) == 0 {
            return (K3_DENY, "PERM_BIT_DENIED");
        }
        if grant.effect_auth < -1 || grant.effect_auth > 1 {
            return (K3_UNKNOWN, "EFFECT_AUTH_OUT_OF_DOMAIN");
        }
        if grant.effect_auth == K3_DENY {
            return (K3_DENY, "EFFECT_AUTH_DENIED");
        }
        if !grant.fresh {
            return (K3_UNKNOWN, "GRANT_STALE");
        }
        if grant.effect_auth == K3_UNKNOWN {
            return (K3_UNKNOWN, "EFFECT_AUTH_UNKNOWN");
        }
        (K3_ALLOW, "OK")
    }

    pub fn alloc(&mut self, requested_bytes: usize, grant: &CallerGrant) -> OwnerOutcome {
        let (gk3, greason) = self.verify_grant(None, 0, grant);
        if gk3 != K3_ALLOW {
            return if gk3 == K3_DENY {
                OwnerOutcome::deny(greason)
            } else {
                OwnerOutcome::unknown(greason)
            };
        }
        if self.exhausted {
            return OwnerOutcome::deny("HANDLE_COUNTER_EXHAUSTED");
        }
        if requested_bytes < 1 || requested_bytes > self.max_alloc_bytes {
            return OwnerOutcome::deny("ALLOC_BYTES_OUT_OF_BOUNDS");
        }
        if self.live_slots >= self.max_slots {
            return OwnerOutcome::deny("SLOT_LIMIT_EXCEEDED");
        }

        let handle_id = self.next_handle_id;
        if handle_id >= self.max_handle_id {
            self.exhausted = true;
        } else {
            match handle_id.checked_add(1) {
                Some(next) => self.next_handle_id = next,
                None => self.exhausted = true,
            }
        }

        let slot = Slot {
            owner_caller_id: grant.caller_id,
            owner_epoch: self.owner_epoch,
            state: STATE_LIVE,
            alloc_len: requested_bytes,
            bytes: vec![0u8; requested_bytes],
        };
        self.slots.insert(handle_id, slot);
        self.live_slots += 1;

        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "ALLOC_OK",
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    fn check_live_handle(&self, handle_id: u64, handle_epoch: u64) -> Result<&Slot, OwnerOutcome> {
        if handle_id < 1 {
            return Err(OwnerOutcome::deny("HANDLE_ID_ZERO_INVALID"));
        }
        if handle_epoch != self.owner_epoch {
            return Err(OwnerOutcome::deny("HANDLE_EPOCH_STALE"));
        }
        let Some(slot) = self.slots.get(&handle_id) else {
            return Err(OwnerOutcome::deny("HANDLE_UNKNOWN"));
        };
        if slot.owner_epoch != self.owner_epoch {
            return Err(OwnerOutcome::deny("SLOT_EPOCH_MISMATCH"));
        }
        match slot.state {
            STATE_LIVE => Ok(slot),
            STATE_FREED_SCRUBBED => Err(OwnerOutcome::deny("HANDLE_ALREADY_FREED")),
            STATE_QUARANTINED => Err(OwnerOutcome::deny("HANDLE_QUARANTINED")),
            _ => Err(OwnerOutcome::deny("HANDLE_STATE_INVALID")),
        }
    }

    pub fn write(
        &mut self,
        handle_id: u64,
        handle_epoch: u64,
        offset: usize,
        data: &[u8],
        grant: &CallerGrant,
    ) -> OwnerOutcome {
        let (owner_caller, alloc_len) = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => (slot.owner_caller_id, slot.alloc_len),
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_grant(Some(owner_caller), PERM_WRITE, grant);
        if gk3 != K3_ALLOW {
            return if gk3 == K3_DENY {
                OwnerOutcome::deny(greason)
            } else {
                OwnerOutcome::unknown(greason)
            };
        }
        if data.is_empty() {
            return OwnerOutcome::deny("BOUNDS_ZERO_LENGTH");
        }
        let Some(end) = offset.checked_add(data.len()) else {
            return OwnerOutcome::deny("BOUNDS_OVERFLOW");
        };
        if end > alloc_len {
            return OwnerOutcome::deny("BOUNDS_OUT_OF_RANGE");
        }
        let Some(slot) = self.slots.get_mut(&handle_id) else {
            return OwnerOutcome::deny("HANDLE_UNKNOWN");
        };
        slot.bytes[offset..end].copy_from_slice(data);
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "WRITE_OK",
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: data.len(),
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    pub fn read(
        &self,
        handle_id: u64,
        handle_epoch: u64,
        offset: usize,
        req_len: usize,
        grant: &CallerGrant,
    ) -> OwnerOutcome {
        let slot = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => slot,
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_grant(Some(slot.owner_caller_id), PERM_READ, grant);
        if gk3 != K3_ALLOW {
            return if gk3 == K3_DENY {
                OwnerOutcome::deny(greason)
            } else {
                OwnerOutcome::unknown(greason)
            };
        }
        if req_len == 0 {
            return OwnerOutcome::deny("BOUNDS_ZERO_LENGTH");
        }
        let Some(end) = offset.checked_add(req_len) else {
            return OwnerOutcome::deny("BOUNDS_OVERFLOW");
        };
        if end > slot.alloc_len {
            return OwnerOutcome::deny("BOUNDS_OUT_OF_RANGE");
        }
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "READ_OK",
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: slot.bytes[offset..end].to_vec(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    pub fn free(
        &mut self,
        handle_id: u64,
        handle_epoch: u64,
        grant: &CallerGrant,
    ) -> OwnerOutcome {
        let owner_caller = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => slot.owner_caller_id,
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_grant(Some(owner_caller), PERM_FREE, grant);
        if gk3 != K3_ALLOW {
            return if gk3 == K3_DENY {
                OwnerOutcome::deny(greason)
            } else {
                OwnerOutcome::unknown(greason)
            };
        }
        let Some(slot) = self.slots.get_mut(&handle_id) else {
            return OwnerOutcome::deny("HANDLE_UNKNOWN");
        };
        let erased_len = slot.bytes.len();
        let verified = scrub_and_verify(&mut slot.bytes);
        if !verified {
            slot.state = STATE_QUARANTINED;
            return OwnerOutcome::deny("ERASE_VERIFICATION_FAILED");
        }
        slot.bytes.clear();
        slot.bytes.shrink_to_fit();
        slot.state = STATE_FREED_SCRUBBED;
        self.live_slots = self.live_slots.saturating_sub(1);

        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "FREE_ERASED_OK",
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: erased_len,
            erase_verified: true,
        }
    }
}

impl Drop for MemoryOwner {
    fn drop(&mut self) {
        for slot in self.slots.values_mut() {
            if !slot.bytes.is_empty() {
                let _ = scrub_and_verify(&mut slot.bytes);
                slot.bytes.clear();
            }
            slot.state = STATE_FREED_SCRUBBED;
        }
        self.live_slots = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_grant(caller_id: u64, perm_mask: u8, epoch: u64) -> CallerGrant {
        CallerGrant {
            caller_id,
            perm_mask,
            grant_epoch: epoch,
            fresh: true,
            revoked: false,
            effect_auth: K3_ALLOW,
            evidence: true,
        }
    }

    #[test]
    fn non_wrapping_64bit_handles_refuse_exhaustion_at_u64_max() {
        let mut owner = MemoryOwner::with_handle_bounds(7, u64::MAX - 1, u64::MAX, 4096, 8).unwrap();
        let g = valid_grant(101, PERM_READ | PERM_WRITE | PERM_FREE, 7);

        let a1 = owner.alloc(16, &g);
        assert_eq!(a1.k3, K3_ALLOW);
        assert_eq!(a1.handle_id, Some(u64::MAX - 1));

        let a2 = owner.alloc(16, &g);
        assert_eq!(a2.k3, K3_ALLOW);
        assert_eq!(a2.handle_id, Some(u64::MAX));
        assert!(owner.stats().exhausted);

        let a3 = owner.alloc(16, &g);
        assert_eq!(a3.k3, K3_DENY);
        assert_eq!(a3.reason, "HANDLE_COUNTER_EXHAUSTED");
        assert_eq!(a3.handle_id, None);
    }

    #[test]
    fn per_use_grant_checked_on_every_operation_zero_cached_auth() {
        let mut owner = MemoryOwner::new(3, 4096, 16).unwrap();
        let full = valid_grant(42, PERM_READ | PERM_WRITE | PERM_FREE, 3);
        let a = owner.alloc(32, &full);
        let hid = a.handle_id.unwrap();

        assert_eq!(owner.write(hid, 3, 0, b"secret", &full).k3, K3_ALLOW);

        // Foreign caller denied
        let foreign = valid_grant(99, PERM_READ | PERM_WRITE | PERM_FREE, 3);
        let r_foreign = owner.read(hid, 3, 0, 6, &foreign);
        assert_eq!(r_foreign.k3, K3_DENY);
        assert_eq!(r_foreign.reason, "CALLER_OWNER_MISMATCH");

        // Missing WRITE bit denied
        let ro = valid_grant(42, PERM_READ, 3);
        assert_eq!(owner.write(hid, 3, 0, b"x", &ro).k3, K3_DENY);
        assert_eq!(owner.read(hid, 3, 0, 6, &ro).data, b"secret");

        // Revoked grant denied immediately
        let mut rev = full.clone();
        rev.revoked = true;
        assert_eq!(owner.read(hid, 3, 0, 6, &rev).k3, K3_DENY);

        // Stale grant withheld (0 UNKNOWN)
        let mut stale = full.clone();
        stale.fresh = false;
        assert_eq!(owner.read(hid, 3, 0, 6, &stale).k3, K3_UNKNOWN);

        // Missing evidence withheld (0 UNKNOWN)
        let mut no_ev = full.clone();
        no_ev.evidence = false;
        assert_eq!(owner.free(hid, 3, &no_ev).k3, K3_UNKNOWN);
    }

    #[test]
    fn bounds_stale_freed_and_verified_erase_on_free() {
        let mut owner = MemoryOwner::new(11, 4096, 16).unwrap();
        let g = valid_grant(7, PERM_READ | PERM_WRITE | PERM_FREE, 11);
        let hid = owner.alloc(8, &g).handle_id.unwrap();

        // Exact boundary succeeds; +1 fails; usize::MAX overflow fails
        assert_eq!(owner.write(hid, 11, 4, b"ABCD", &g).k3, K3_ALLOW);
        assert_eq!(owner.write(hid, 11, 5, b"ABCD", &g).reason, "BOUNDS_OUT_OF_RANGE");
        assert_eq!(owner.read(hid, 11, usize::MAX, 1, &g).reason, "BOUNDS_OVERFLOW");
        assert_eq!(owner.read(hid, 11, 0, 0, &g).reason, "BOUNDS_ZERO_LENGTH");

        // Stale epoch / unknown handle denied
        assert_eq!(owner.read(hid, 10, 0, 4, &g).reason, "HANDLE_EPOCH_STALE");
        assert_eq!(owner.read(9999, 11, 0, 4, &g).reason, "HANDLE_UNKNOWN");

        // Free erases memory and verifies all-zero
        let f = owner.free(hid, 11, &g);
        assert_eq!(f.k3, K3_ALLOW);
        assert!(f.erase_verified);
        assert_eq!(f.erased_bytes, 8);
        assert_eq!(owner.stats().live_slots, 0);

        // Use-after-free and double-free refused
        assert_eq!(owner.read(hid, 11, 0, 4, &g).reason, "HANDLE_ALREADY_FREED");
        assert_eq!(owner.write(hid, 11, 0, b"X", &g).reason, "HANDLE_ALREADY_FREED");
        assert_eq!(owner.free(hid, 11, &g).reason, "HANDLE_ALREADY_FREED");
    }
}
