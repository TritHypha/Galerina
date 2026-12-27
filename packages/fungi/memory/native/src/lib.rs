#![forbid(unsafe_code)]

//! Phase 3 Memory (Slices 99-100): Minimal Single Memory Owner with Cryptographically
//! Authenticated Ed25519 Grants & Live Signed Revocation Checking.
//!
//! Security invariants enforced independently of any host or WASM runtime:
//! 1. Single memory owner with strictly private handle table (no public access to slots/bytes).
//! 2. Non-wrapping 64-bit monotonic handles (u64 starting at 1, checked_add(1), -1 DENY on exhaustion).
//! 3. Out-of-band trusted Ed25519 authority public key configured at owner init; self-supplied
//!    public keys in grants are refused (-1 DENY); unconfigured key withholds (0 UNKNOWN).
//! 4. Every alloc/write/read/free requires a fresh Ed25519-signed grant (verify_strict) bound
//!    to grant_id, caller_id, perm_mask, grant_epoch, exact program_digest, issued_at_ms,
//!    expires_at_ms (live wall-clock), and effect_auth. Zero cached authorization.
//! 5. Current signed revocation list checked on every use: monotonic revocation_seq (no rollback),
//!    matching epoch & program_digest, live wall-clock freshness (stale/missing -> 0 UNKNOWN),
//!    and revoked grant_id -> -1 DENY.
//! 6. Checked bounds on every read/write, stale/forged/freed handle refusal, and M05 verified
//!    memory erasure on free (+ Drop scrub).

use ed25519_dalek::{Signature, VerifyingKey};
use std::collections::{BTreeMap, BTreeSet};
use std::hint::black_box;
use std::sync::atomic::{compiler_fence, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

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

pub const MAX_FUTURE_SKEW_MS: u64 = 5_000;
pub const MAX_GRANT_TTL_MS: u64 = 3_600_000;
pub const MAX_REVOCATION_IDS: usize = 4096;

pub const DEFAULT_MAX_ALLOC_BYTES: usize = 1_048_576;
pub const DEFAULT_MAX_SLOTS: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignedGrant {
    pub grant_id: u64,
    pub caller_id: u64,
    pub perm_mask: u8,
    pub grant_epoch: u64,
    pub program_digest: String,
    pub issued_at_ms: u64,
    pub expires_at_ms: u64,
    pub effect_auth: i8,
    pub signature_hex: String,
    pub self_pubkey_present: bool,
    pub evidence: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignedRevocationSnapshot {
    pub revocation_seq: u64,
    pub revocation_epoch: u64,
    pub program_digest: String,
    pub issued_at_ms: u64,
    pub expires_at_ms: u64,
    pub revoked_grant_ids: Vec<u64>,
    pub signature_hex: String,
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
    pub trusted_key_configured: bool,
    pub revocation_seq: u64,
    pub revoked_count: usize,
    pub handle_table_private: bool,
    pub single_owner_enforced: bool,
}

struct Slot {
    owner_caller_id: u64,
    owner_epoch: u64,
    state: u8,
    alloc_len: usize,
    bytes: Vec<u8>,
}

struct VerifiedRevocationState {
    revocation_seq: u64,
    expires_at_ms: u64,
    revoked_grant_ids: BTreeSet<u64>,
}

/// Single memory owner with a strictly private handle table and out-of-band Ed25519 trust anchor.
pub struct MemoryOwner {
    owner_epoch: u64,
    next_handle_id: u64,
    max_handle_id: u64,
    exhausted: bool,
    max_alloc_bytes: usize,
    max_slots: usize,
    live_slots: usize,
    expected_program_digest: String,
    trusted_verifying_key: Option<VerifyingKey>,
    revocation_state: Option<VerifiedRevocationState>,
    slots: BTreeMap<u64, Slot>,
}

pub fn now_unix_ms() -> Option<u64> {
    let dur = SystemTime::now().duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(dur.as_millis()).ok()
}

pub fn is_valid_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn decode_hex_exact<const N: usize>(hex: &str) -> Option<[u8; N]> {
    if hex.len() != N * 2 {
        return None;
    }
    let b = hex.as_bytes();
    let mut out = [0u8; N];
    let mut i = 0;
    while i < N {
        let hi = hex_nibble(b[i * 2])?;
        let lo = hex_nibble(b[i * 2 + 1])?;
        out[i] = (hi << 4) | lo;
        i += 1;
    }
    Some(out)
}

fn hex_nibble(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

pub fn canonical_grant_payload(g: &SignedGrant) -> String {
    format!(
        "galerina.secure-memory-grant.v1|grant_id={}|caller_id={}|perm_mask={}|grant_epoch={}|program_digest={}|issued_at_ms={}|expires_at_ms={}|effect_auth={}",
        g.grant_id,
        g.caller_id,
        g.perm_mask,
        g.grant_epoch,
        g.program_digest,
        g.issued_at_ms,
        g.expires_at_ms,
        g.effect_auth
    )
}

pub fn canonical_revocation_payload(r: &SignedRevocationSnapshot) -> String {
    let mut sorted = r.revoked_grant_ids.clone();
    sorted.sort_unstable();
    sorted.dedup();
    let ids_csv = sorted
        .iter()
        .map(|id| id.to_string())
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "galerina.secure-memory-revocation.v1|revocation_seq={}|revocation_epoch={}|program_digest={}|issued_at_ms={}|expires_at_ms={}|revoked_ids={}",
        r.revocation_seq,
        r.revocation_epoch,
        r.program_digest,
        r.issued_at_ms,
        r.expires_at_ms,
        ids_csv
    )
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
    pub fn with_config(
        owner_epoch: u64,
        initial_handle_id: u64,
        max_handle_id: u64,
        max_alloc_bytes: usize,
        max_slots: usize,
        expected_program_digest: String,
        trusted_authority_pubkey_hex: Option<&str>,
    ) -> Option<Self> {
        if owner_epoch < 1 || initial_handle_id < 1 || initial_handle_id > max_handle_id {
            return None;
        }
        if max_alloc_bytes < 1 || max_alloc_bytes > 67_108_864 || max_slots < 1 || max_slots > 4096 {
            return None;
        }
        if !is_valid_sha256_hex(&expected_program_digest) {
            return None;
        }
        let trusted_verifying_key = match trusted_authority_pubkey_hex {
            None | Some("") | Some("NONE") => None,
            Some(hex) => {
                let raw = decode_hex_exact::<32>(hex)?;
                Some(VerifyingKey::from_bytes(&raw).ok()?)
            }
        };
        Some(Self {
            owner_epoch,
            next_handle_id: initial_handle_id,
            max_handle_id,
            exhausted: false,
            max_alloc_bytes,
            max_slots,
            live_slots: 0,
            expected_program_digest,
            trusted_verifying_key,
            revocation_state: None,
            slots: BTreeMap::new(),
        })
    }

    pub fn stats(&self) -> OwnerStats {
        let (revocation_seq, revoked_count) = match &self.revocation_state {
            Some(r) => (r.revocation_seq, r.revoked_grant_ids.len()),
            None => (0, 0),
        };
        OwnerStats {
            owner_epoch: self.owner_epoch,
            live_slots: self.live_slots,
            max_slots: self.max_slots,
            max_alloc_bytes: self.max_alloc_bytes,
            exhausted: self.exhausted,
            trusted_key_configured: self.trusted_verifying_key.is_some(),
            revocation_seq,
            revoked_count,
            handle_table_private: true,
            single_owner_enforced: true,
        }
    }

    pub fn sync_revocation(&mut self, snap: &SignedRevocationSnapshot) -> OwnerOutcome {
        self.sync_revocation_at(snap, now_unix_ms())
    }

    pub fn sync_revocation_at(
        &mut self,
        snap: &SignedRevocationSnapshot,
        now_ms_opt: Option<u64>,
    ) -> OwnerOutcome {
        if !snap.evidence {
            return OwnerOutcome::unknown("REVOCATION_EVIDENCE_MISSING");
        }
        let Some(vk) = &self.trusted_verifying_key else {
            return OwnerOutcome::unknown("TRUSTED_KEY_UNCONFIGURED");
        };
        let Some(now_ms) = now_ms_opt else {
            return OwnerOutcome::unknown("WALL_CLOCK_UNAVAILABLE");
        };
        if snap.revoked_grant_ids.len() > MAX_REVOCATION_IDS {
            return OwnerOutcome::deny("REVOCATION_LIST_TOO_LARGE");
        }
        if snap.signature_hex.is_empty() {
            return OwnerOutcome::deny("REVOCATION_UNSIGNED");
        }
        let Some(sig_bytes) = decode_hex_exact::<64>(&snap.signature_hex) else {
            return OwnerOutcome::deny("REVOCATION_SIGNATURE_INVALID");
        };
        let sig = Signature::from_bytes(&sig_bytes);
        let payload = canonical_revocation_payload(snap);
        if vk.verify_strict(payload.as_bytes(), &sig).is_err() {
            return OwnerOutcome::deny("REVOCATION_SIGNATURE_INVALID");
        }
        if snap.revocation_epoch != self.owner_epoch {
            return OwnerOutcome::deny("REVOCATION_EPOCH_MISMATCH");
        }
        if snap.program_digest != self.expected_program_digest {
            return OwnerOutcome::deny("REVOCATION_PROGRAM_MISMATCH");
        }
        if let Some(cur) = &self.revocation_state {
            if snap.revocation_seq < cur.revocation_seq {
                return OwnerOutcome::deny("REVOCATION_SEQ_ROLLBACK");
            }
        }
        if snap.issued_at_ms >= snap.expires_at_ms
            || snap.expires_at_ms.saturating_sub(snap.issued_at_ms) > MAX_GRANT_TTL_MS
            || snap.issued_at_ms > now_ms.saturating_add(MAX_FUTURE_SKEW_MS)
        {
            return OwnerOutcome::deny("REVOCATION_TIMESTAMP_INVALID");
        }
        if now_ms > snap.expires_at_ms {
            return OwnerOutcome::unknown("REVOCATION_STATE_STALE");
        }

        let mut set = BTreeSet::new();
        for &id in &snap.revoked_grant_ids {
            set.insert(id);
        }
        self.revocation_state = Some(VerifiedRevocationState {
            revocation_seq: snap.revocation_seq,
            expires_at_ms: snap.expires_at_ms,
            revoked_grant_ids: set,
        });
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "REVOKE_SYNC_OK",
            handle_id: None,
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    fn verify_authenticated_grant(
        &self,
        expected_owner_caller: Option<u64>,
        required_perm_bit: u8,
        grant: &SignedGrant,
        now_ms_opt: Option<u64>,
    ) -> (i8, &'static str) {
        if !grant.evidence {
            return (K3_UNKNOWN, "GRANT_EVIDENCE_MISSING");
        }
        if grant.self_pubkey_present {
            return (K3_DENY, "SELF_SUPPLIED_PUBKEY_REFUSED");
        }
        let Some(vk) = &self.trusted_verifying_key else {
            return (K3_UNKNOWN, "TRUSTED_KEY_UNCONFIGURED");
        };
        let Some(now_ms) = now_ms_opt else {
            return (K3_UNKNOWN, "WALL_CLOCK_UNAVAILABLE");
        };
        if grant.grant_id < 1 {
            return (K3_DENY, "GRANT_ID_INVALID");
        }
        if grant.signature_hex.is_empty() {
            return (K3_DENY, "GRANT_UNSIGNED");
        }
        let Some(sig_bytes) = decode_hex_exact::<64>(&grant.signature_hex) else {
            return (K3_DENY, "GRANT_SIGNATURE_INVALID");
        };
        let sig = Signature::from_bytes(&sig_bytes);
        let payload = canonical_grant_payload(grant);
        if vk.verify_strict(payload.as_bytes(), &sig).is_err() {
            return (K3_DENY, "GRANT_SIGNATURE_INVALID");
        }
        if grant.program_digest != self.expected_program_digest {
            return (K3_DENY, "GRANT_PROGRAM_MISMATCH");
        }
        if grant.grant_epoch != self.owner_epoch {
            return (K3_DENY, "GRANT_EPOCH_MISMATCH");
        }
        if grant.issued_at_ms >= grant.expires_at_ms
            || grant.expires_at_ms.saturating_sub(grant.issued_at_ms) > MAX_GRANT_TTL_MS
            || grant.issued_at_ms > now_ms.saturating_add(MAX_FUTURE_SKEW_MS)
        {
            return (K3_DENY, "GRANT_TIMESTAMP_INVALID");
        }
        if now_ms > grant.expires_at_ms {
            return (K3_DENY, "GRANT_EXPIRED");
        }

        // Check current signed revocation state on EVERY use!
        let Some(rev) = &self.revocation_state else {
            return (K3_UNKNOWN, "REVOCATION_STATE_MISSING");
        };
        if rev.revoked_grant_ids.contains(&grant.grant_id) {
            return (K3_DENY, "GRANT_REVOKED");
        }
        if now_ms > rev.expires_at_ms {
            return (K3_UNKNOWN, "REVOCATION_STATE_STALE");
        }

        if grant.caller_id < 1 {
            return (K3_DENY, "CALLER_ID_INVALID");
        }
        if let Some(owner_id) = expected_owner_caller {
            if grant.caller_id != owner_id {
                return (K3_DENY, "CALLER_OWNER_MISMATCH");
            }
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
        if grant.effect_auth == K3_UNKNOWN {
            return (K3_UNKNOWN, "EFFECT_AUTH_UNKNOWN");
        }
        (K3_ALLOW, "OK")
    }

    pub fn alloc(&mut self, requested_bytes: usize, grant: &SignedGrant) -> OwnerOutcome {
        self.alloc_at(requested_bytes, grant, now_unix_ms())
    }

    pub fn alloc_at(
        &mut self,
        requested_bytes: usize,
        grant: &SignedGrant,
        now_ms_opt: Option<u64>,
    ) -> OwnerOutcome {
        let (gk3, greason) = self.verify_authenticated_grant(None, 0, grant, now_ms_opt);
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
        grant: &SignedGrant,
    ) -> OwnerOutcome {
        self.write_at(handle_id, handle_epoch, offset, data, grant, now_unix_ms())
    }

    pub fn write_at(
        &mut self,
        handle_id: u64,
        handle_epoch: u64,
        offset: usize,
        data: &[u8],
        grant: &SignedGrant,
        now_ms_opt: Option<u64>,
    ) -> OwnerOutcome {
        let (owner_caller, alloc_len) = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => (slot.owner_caller_id, slot.alloc_len),
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_authenticated_grant(Some(owner_caller), PERM_WRITE, grant, now_ms_opt);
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
        grant: &SignedGrant,
    ) -> OwnerOutcome {
        self.read_at(handle_id, handle_epoch, offset, req_len, grant, now_unix_ms())
    }

    pub fn read_at(
        &self,
        handle_id: u64,
        handle_epoch: u64,
        offset: usize,
        req_len: usize,
        grant: &SignedGrant,
        now_ms_opt: Option<u64>,
    ) -> OwnerOutcome {
        let slot = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => slot,
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_authenticated_grant(Some(slot.owner_caller_id), PERM_READ, grant, now_ms_opt);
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
        grant: &SignedGrant,
    ) -> OwnerOutcome {
        self.free_at(handle_id, handle_epoch, grant, now_unix_ms())
    }

    pub fn free_at(
        &mut self,
        handle_id: u64,
        handle_epoch: u64,
        grant: &SignedGrant,
        now_ms_opt: Option<u64>,
    ) -> OwnerOutcome {
        let owner_caller = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => slot.owner_caller_id,
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_authenticated_grant(Some(owner_caller), PERM_FREE, grant, now_ms_opt);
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
    /// Explicitly scrub and verify all remaining live allocations at session end.
    pub fn close_and_scrub_all(&mut self) -> OwnerOutcome {
        let mut total_erased: usize = 0;
        let mut all_verified = true;
        for slot in self.slots.values_mut() {
            if slot.state == STATE_LIVE || !slot.bytes.is_empty() {
                let len = slot.bytes.len();
                let ok = scrub_and_verify(&mut slot.bytes);
                if !ok {
                    slot.state = STATE_QUARANTINED;
                    all_verified = false;
                } else {
                    total_erased = total_erased.saturating_add(len);
                    slot.bytes.clear();
                    slot.bytes.shrink_to_fit();
                    slot.state = STATE_FREED_SCRUBBED;
                }
            }
        }
        self.live_slots = 0;
        if !all_verified {
            return OwnerOutcome::deny("SESSION_SCRUB_VERIFICATION_FAILED");
        }
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "SESSION_SCRUBBED_OK",
            handle_id: None,
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: total_erased,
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
    use ed25519_dalek::{Signer, SigningKey};

    const TEST_PROG: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const OTHER_PROG: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    fn to_hex(bytes: &[u8]) -> String {
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let mut s = String::with_capacity(bytes.len() * 2);
        for &b in bytes {
            s.push(HEX[(b >> 4) as usize] as char);
            s.push(HEX[(b & 0x0f) as usize] as char);
        }
        s
    }

    fn ephemeral_key(seed: u8) -> (SigningKey, String) {
        let sk = SigningKey::from_bytes(&[seed; 32]);
        let pk_hex = to_hex(sk.verifying_key().as_bytes());
        (sk, pk_hex)
    }

    fn sign_grant(sk: &SigningKey, mut g: SignedGrant) -> SignedGrant {
        let payload = canonical_grant_payload(&g);
        let sig = sk.sign(payload.as_bytes());
        g.signature_hex = to_hex(&sig.to_bytes());
        g
    }

    fn sign_rev(sk: &SigningKey, mut r: SignedRevocationSnapshot) -> SignedRevocationSnapshot {
        let payload = canonical_revocation_payload(&r);
        let sig = sk.sign(payload.as_bytes());
        r.signature_hex = to_hex(&sig.to_bytes());
        r
    }

    fn make_grant(sk: &SigningKey, grant_id: u64, caller_id: u64, perm_mask: u8, epoch: u64, now: u64) -> SignedGrant {
        sign_grant(
            sk,
            SignedGrant {
                grant_id,
                caller_id,
                perm_mask,
                grant_epoch: epoch,
                program_digest: TEST_PROG.to_string(),
                issued_at_ms: now.saturating_sub(100),
                expires_at_ms: now + 60_000,
                effect_auth: K3_ALLOW,
                signature_hex: String::new(),
                self_pubkey_present: false,
                evidence: true,
            },
        )
    }

    fn make_rev(sk: &SigningKey, seq: u64, epoch: u64, revoked: Vec<u64>, now: u64) -> SignedRevocationSnapshot {
        sign_rev(
            sk,
            SignedRevocationSnapshot {
                revocation_seq: seq,
                revocation_epoch: epoch,
                program_digest: TEST_PROG.to_string(),
                issued_at_ms: now.saturating_sub(100),
                expires_at_ms: now + 60_000,
                revoked_grant_ids: revoked,
                signature_hex: String::new(),
                evidence: true,
            },
        )
    }

    #[test]
    fn non_wrapping_64bit_handles_refuse_exhaustion_at_u64_max() {
        let (sk, pk_hex) = ephemeral_key(11);
        let now = 1_700_000_000_000u64;
        let mut owner = MemoryOwner::with_config(7, u64::MAX - 1, u64::MAX, 4096, 8, TEST_PROG.to_string(), Some(&pk_hex)).unwrap();
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, 1, 7, vec![], now), Some(now)).k3, K3_ALLOW);

        let g = make_grant(&sk, 1, 101, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        assert_eq!(owner.alloc_at(16, &g, Some(now)).handle_id, Some(u64::MAX - 1));
        assert_eq!(owner.alloc_at(16, &g, Some(now)).handle_id, Some(u64::MAX));
        let third = owner.alloc_at(16, &g, Some(now));
        assert_eq!(third.k3, K3_DENY);
        assert_eq!(third.reason, "HANDLE_COUNTER_EXHAUSTED");
    }

    #[test]
    fn refuses_unsigned_forged_expired_mismatched_self_pubkey_and_revoked_grants() {
        let (sk, pk_hex) = ephemeral_key(22);
        let (rogue_sk, _) = ephemeral_key(99);
        let now = 1_700_000_000_000u64;
        let mut owner = MemoryOwner::with_config(7, 1, u64::MAX, 4096, 16, TEST_PROG.to_string(), Some(&pk_hex)).unwrap();

        // Missing revocation snapshot -> 0 UNKNOWN withhold
        let g1 = make_grant(&sk, 50, 42, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        let no_rev = owner.alloc_at(16, &g1, Some(now));
        assert_eq!(no_rev.k3, K3_UNKNOWN);
        assert_eq!(no_rev.reason, "REVOCATION_STATE_MISSING");

        // Sync fresh revocation snapshot
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, 1, 7, vec![], now), Some(now)).k3, K3_ALLOW);
        let hid = owner.alloc_at(16, &g1, Some(now)).handle_id.unwrap();
        assert_eq!(owner.write_at(hid, 7, 0, b"secret", &g1, Some(now)).k3, K3_ALLOW);

        // Unsigned grant -> -1 DENY
        let mut unsigned = g1.clone();
        unsigned.signature_hex.clear();
        assert_eq!(owner.read_at(hid, 7, 0, 6, &unsigned, Some(now)).reason, "GRANT_UNSIGNED");

        // Forged (signed by rogue key) -> -1 DENY
        let forged = make_grant(&rogue_sk, 51, 42, PERM_READ, 7, now);
        assert_eq!(owner.read_at(hid, 7, 0, 6, &forged, Some(now)).reason, "GRANT_SIGNATURE_INVALID");

        // Tampered caller_id after signing -> -1 DENY
        let mut tampered = g1.clone();
        tampered.caller_id = 43;
        assert_eq!(owner.read_at(hid, 7, 0, 6, &tampered, Some(now)).reason, "GRANT_SIGNATURE_INVALID");

        // Self-supplied pubkey -> -1 DENY
        let mut self_pk = g1.clone();
        self_pk.self_pubkey_present = true;
        assert_eq!(owner.read_at(hid, 7, 0, 6, &self_pk, Some(now)).reason, "SELF_SUPPLIED_PUBKEY_REFUSED");

        // Wrong program digest (validly signed by authority for another program) -> -1 DENY
        let wrong_prog = sign_grant(&sk, SignedGrant { program_digest: OTHER_PROG.to_string(), ..g1.clone() });
        assert_eq!(owner.read_at(hid, 7, 0, 6, &wrong_prog, Some(now)).reason, "GRANT_PROGRAM_MISMATCH");

        // Expired grant -> -1 DENY
        assert_eq!(owner.read_at(hid, 7, 0, 6, &g1, Some(now + 120_000)).reason, "GRANT_EXPIRED");

        // Live revocation check on every use: revoke grant_id 50 at seq 2 -> immediate -1 DENY
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, 2, 7, vec![50], now), Some(now)).k3, K3_ALLOW);
        assert_eq!(owner.read_at(hid, 7, 0, 6, &g1, Some(now)).reason, "GRANT_REVOKED");

        // Rollback to seq 1 refused -> -1 DENY
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, 1, 7, vec![], now), Some(now)).reason, "REVOCATION_SEQ_ROLLBACK");

        // Fresh non-revoked grant_id 52 can still free & erase
        let g2 = make_grant(&sk, 52, 42, PERM_FREE, 7, now);
        let f = owner.free_at(hid, 7, &g2, Some(now));
        assert_eq!(f.k3, K3_ALLOW);
        assert!(f.erase_verified);
        assert_eq!(f.erased_bytes, 16);
    }

    #[test]
    fn unconfigured_trusted_key_withholds_all_operations() {
        let (sk, _) = ephemeral_key(33);
        let now = 1_700_000_000_000u64;
        let mut owner = MemoryOwner::with_config(1, 1, u64::MAX, 4096, 8, TEST_PROG.to_string(), None).unwrap();
        let g = make_grant(&sk, 1, 7, PERM_READ | PERM_WRITE | PERM_FREE, 1, now);
        let a = owner.alloc_at(8, &g, Some(now));
        assert_eq!(a.k3, K3_UNKNOWN);
        assert_eq!(a.reason, "TRUSTED_KEY_UNCONFIGURED");
    }
}
