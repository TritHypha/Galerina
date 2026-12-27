#![forbid(unsafe_code)]

//! Phase 3 Memory (Slices 99-101): Shared Single Memory Owner with Session-Bound Ed25519
//! Grants, Cross-Session Anti-Replay, and Monotonic Live Signed Revocation.
//!
//! Security invariants enforced independently of any host or WASM runtime:
//! 1. Single persistent memory owner shared across native, WASM hybrid, and SLIDE/VOK paths,
//!    with one strictly private handle table and one non-wrapping 64-bit monotonic counter.
//! 2. Out-of-band trusted Ed25519 authority public key ONLY (CLI/env); stdin/self-supplied keys refused.
//! 3. Unique 128-bit session_nonce (32 lowercase hex chars) per session tracked in used_session_nonces
//!    (refuses replay with -1 DENY). Every grant and revocation snapshot is cryptographically bound
//!    to the active session_nonce (v2 domain-separated payloads), closing cross-session replay.
//! 4. Owner-wide monotonic revocation_seq high-water mark persists across sessions (an older
//!    revocation snapshot can never be replayed in a new session).
//! 5. Per-use live wall-clock expiry + revocation check on every alloc/write/read/free (zero cache).
//! 6. Explicit per-session erasure on END_SESSION + full scrub on SHUTDOWN and Drop.

use ed25519_dalek::{Signature, VerifyingKey};
pub mod ipc_aead;

use sha2::{Digest, Sha256};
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
pub const MAX_TRACKED_SESSIONS: usize = 4096;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignedGrant {
    pub session_nonce: String,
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
    pub session_nonce: String,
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
    pub session_nonce: Option<String>,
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
            session_nonce: None,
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
            session_nonce: None,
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
    pub sessions_started: usize,
    pub total_ops_executed: u64,
    pub handle_table_private: bool,
    pub single_owner_enforced: bool,
}

struct Slot {
    session_nonce: String,
    owner_caller_id: u64,
    owner_epoch: u64,
    state: u8,
    alloc_len: usize,
    bytes: Vec<u8>,
}

struct VerifiedRevocationState {
    session_nonce: String,
    revocation_seq: u64,
    expires_at_ms: u64,
    revoked_grant_ids: BTreeSet<u64>,
}

/// Shared single memory owner with private handle table, session anti-replay, and Ed25519 trust anchor.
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
    active_session_nonce: Option<String>,
    active_session_program_digest: Option<String>,
    used_session_nonces: BTreeSet<String>,
    revocation_high_water_seq: u64,
    revocation_state: Option<VerifiedRevocationState>,
    total_ops_executed: u64,
    slots: BTreeMap<u64, Slot>,
}

pub fn now_unix_ms() -> Option<u64> {
    let dur = SystemTime::now().duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(dur.as_millis()).ok()
}

pub fn is_valid_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn generate_os_ipc_token() -> Result<String, &'static str> {
    let mut raw = [0u8; 32];
    getrandom::getrandom(&mut raw).map_err(|_| "OS_CSPRNG_UNAVAILABLE")?;
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(64);
    for &b in &raw {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    Ok(out)
}

/// Explicitly scrub a temporary secret byte buffer without unsafe code.
pub fn scrub_bytes(buf: &mut [u8]) {
    for b in buf.iter_mut() {
        *b = 0;
    }
    std::hint::black_box(buf);
}

fn bytes_to_lower_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

/// Standard RFC 2104 HMAC-SHA256 (pure safe Rust, scrubs key pads before return).
pub fn hmac_sha256_bytes(key: &[u8], message: &[u8]) -> [u8; 32] {
    const BLOCK: usize = 64;
    let mut key_block = [0u8; BLOCK];
    if key.len() > BLOCK {
        let hashed = Sha256::digest(key);
        key_block[..32].copy_from_slice(&hashed);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; BLOCK];
    let mut opad = [0x5cu8; BLOCK];
    for i in 0..BLOCK {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }
    let mut inner = Sha256::new();
    inner.update(&ipad);
    inner.update(message);
    let mut inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(&opad);
    outer.update(&inner_hash);
    let outer_hash = outer.finalize();

    let mut out = [0u8; 32];
    out.copy_from_slice(&outer_hash);
    scrub_bytes(&mut key_block);
    scrub_bytes(&mut ipad);
    scrub_bytes(&mut opad);
    scrub_bytes(&mut inner_hash);
    out
}

pub fn hmac_sha256_hex(key: &[u8], message: &[u8]) -> String {
    let mut mac = hmac_sha256_bytes(key, message);
    let hex = bytes_to_lower_hex(&mac);
    scrub_bytes(&mut mac);
    hex
}

/// Compute a domain-separated RFC 2104 HMAC-SHA256 mutual-authentication MAC for loopback IPC.
/// Neither side ever sends `ipc_token` in plaintext over the socket.
pub fn compute_ipc_auth_mac(role: &str, ipc_token: &str, client_nonce: &str, server_nonce: &str) -> String {
    let msg = format!(
        "galerina.memory-owner.ipc-mutual-auth.v2|{}|{}|{}",
        role, client_nonce, server_nonce
    );
    hmac_sha256_hex(ipc_token.as_bytes(), msg.as_bytes())
}

/// Derive a per-connection 256-bit IPC session key bound to both handshake nonces via HMAC-SHA256.
pub fn derive_ipc_session_key(ipc_token: &str, client_nonce: &str, server_nonce: &str) -> [u8; 32] {
    let msg = format!(
        "galerina.memory-owner.ipc-session-key.v1|{}|{}",
        client_nonce, server_nonce
    );
    hmac_sha256_bytes(ipc_token.as_bytes(), msg.as_bytes())
}

/// Compute per-message RFC 2104 HMAC-SHA256 bound to direction ("c2s" or "s2c"), strict monotonic seq, and payload.
pub fn compute_ipc_frame_mac(session_key: &[u8; 32], direction: &str, seq: u64, payload: &str) -> String {
    let msg = format!(
        "galerina.memory-owner.ipc-frame.v1|{}|{}|{}",
        direction, seq, payload
    );
    hmac_sha256_hex(session_key, msg.as_bytes())
}

/// Format an authenticated loopback IPC frame: MSG\t<seq>\t<hmac_64hex>\t<payload>.
pub fn format_ipc_frame(session_key: &[u8; 32], direction: &str, seq: u64, payload: &str) -> String {
    let mac = compute_ipc_frame_mac(session_key, direction, seq, payload);
    format!("MSG\t{}\t{}\t{}", seq, mac, payload)
}

/// Verify an authenticated loopback IPC frame against direction, expected monotonic seq, and HMAC-SHA256.
/// Rejects unauthenticated frames, tampered payloads/MACs, replays, reordered frames, and direction reflection.
pub fn verify_ipc_frame<'a>(
    session_key: &[u8; 32],
    direction: &str,
    expected_seq: u64,
    raw_line: &'a str,
) -> Result<&'a str, &'static str> {
    let mut it = raw_line.splitn(4, '\t');
    let tag = it.next().ok_or("IPC_FRAME_MALFORMED")?;
    let seq_str = it.next().ok_or("IPC_FRAME_MALFORMED")?;
    let mac_hex = it.next().ok_or("IPC_FRAME_MALFORMED")?;
    let payload = it.next().ok_or("IPC_FRAME_MALFORMED")?;
    if tag != "MSG" || mac_hex.len() != 64 {
        return Err("IPC_FRAME_MALFORMED");
    }
    let seq = seq_str.parse::<u64>().map_err(|_| "IPC_FRAME_BAD_SEQ")?;
    if seq != expected_seq {
        return Err("IPC_FRAME_REPLAY_OR_REORDER");
    }
    let expected_mac = compute_ipc_frame_mac(session_key, direction, seq, payload);
    if !constant_time_eq_str(mac_hex, &expected_mac) {
        return Err("IPC_FRAME_AUTH_FAILED");
    }
    Ok(payload)
}

pub fn constant_time_eq_str(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for i in 0..ab.len() {
        diff |= ab[i] ^ bb[i];
    }
    diff == 0
}

pub fn generate_os_session_nonce() -> Result<String, &'static str> {
    let mut raw = [0u8; 16];
    getrandom::getrandom(&mut raw).map_err(|_| "OS_CSPRNG_UNAVAILABLE")?;
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(32);
    for &b in &raw {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    Ok(out)
}

pub fn is_valid_session_nonce(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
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
        "galerina.secure-memory-grant.v2|session_nonce={}|grant_id={}|caller_id={}|perm_mask={}|grant_epoch={}|program_digest={}|issued_at_ms={}|expires_at_ms={}|effect_auth={}",
        g.session_nonce,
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
        "galerina.secure-memory-revocation.v2|session_nonce={}|revocation_seq={}|revocation_epoch={}|program_digest={}|issued_at_ms={}|expires_at_ms={}|revoked_ids={}",
        r.session_nonce,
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
            active_session_nonce: None,
            active_session_program_digest: None,
            used_session_nonces: BTreeSet::new(),
            revocation_high_water_seq: 0,
            revocation_state: None,
            total_ops_executed: 0,
            slots: BTreeMap::new(),
        })
    }

    pub fn stats(&self) -> OwnerStats {
        let revoked_count = match &self.revocation_state {
            Some(r) => r.revoked_grant_ids.len(),
            None => 0,
        };
        OwnerStats {
            owner_epoch: self.owner_epoch,
            live_slots: self.live_slots,
            max_slots: self.max_slots,
            max_alloc_bytes: self.max_alloc_bytes,
            exhausted: self.exhausted,
            trusted_key_configured: self.trusted_verifying_key.is_some(),
            revocation_seq: self.revocation_high_water_seq,
            revoked_count,
            sessions_started: self.used_session_nonces.len(),
            total_ops_executed: self.total_ops_executed,
            handle_table_private: true,
            single_owner_enforced: true,
        }
    }

    /// Generate a fresh 128-bit session nonce from the OS CSPRNG (caller cannot choose nonces).
    pub fn begin_session(&mut self) -> OwnerOutcome {
        self.begin_session_for_program(None)
    }

    /// Generate a fresh 128-bit OS-CSPRNG session nonce bound to an explicit 64-hex program_digest
    /// (or the owner's default program_digest when None), allowing ONE shared owner to serve
    /// multiple distinct programs without weakening per-session program binding.
    pub fn begin_session_for_program(&mut self, program_digest: Option<&str>) -> OwnerOutcome {
        if self.active_session_nonce.is_some() {
            return OwnerOutcome::deny("SESSION_ALREADY_ACTIVE");
        }
        if self.used_session_nonces.len() >= MAX_TRACKED_SESSIONS {
            return OwnerOutcome::deny("SESSION_LIMIT_EXCEEDED");
        }
        let bound_prog = match program_digest {
            Some(pd) => {
                if !is_valid_sha256_hex(pd) {
                    return OwnerOutcome::deny("SESSION_PROGRAM_DIGEST_INVALID");
                }
                pd.to_string()
            }
            None => self.expected_program_digest.clone(),
        };
        let nonce = match generate_os_session_nonce() {
            Ok(n) => n,
            Err(reason) => return OwnerOutcome::unknown(reason),
        };
        if self.used_session_nonces.contains(&nonce) {
            return OwnerOutcome::deny("SESSION_NONCE_REPLAYED");
        }
        self.used_session_nonces.insert(nonce.clone());
        self.active_session_nonce = Some(nonce.clone());
        self.active_session_program_digest = Some(bound_prog);
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "SESSION_BEGIN_OK",
            session_nonce: Some(nonce),
            handle_id: None,
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    pub fn end_session(&mut self, session_nonce: &str) -> OwnerOutcome {
        let Some(active) = &self.active_session_nonce else {
            return OwnerOutcome::deny("NO_ACTIVE_SESSION");
        };
        if active != session_nonce {
            return OwnerOutcome::deny("SESSION_NONCE_MISMATCH");
        }
        let mut total_erased: usize = 0;
        let mut all_verified = true;
        for slot in self.slots.values_mut() {
            if slot.session_nonce == session_nonce && (slot.state == STATE_LIVE || !slot.bytes.is_empty()) {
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
                    self.live_slots = self.live_slots.saturating_sub(1);
                }
            }
        }
        self.active_session_nonce = None;
        self.active_session_program_digest = None;
        if !all_verified {
            return OwnerOutcome::deny("SESSION_SCRUB_VERIFICATION_FAILED");
        }
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "SESSION_SCRUBBED_OK",
            session_nonce: None,
            handle_id: None,
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: total_erased,
            erase_verified: true,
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
        self.total_ops_executed = self.total_ops_executed.saturating_add(1);
        if !snap.evidence {
            return OwnerOutcome::unknown("REVOCATION_EVIDENCE_MISSING");
        }
        let Some(active_nonce) = &self.active_session_nonce else {
            return OwnerOutcome::deny("NO_ACTIVE_SESSION");
        };
        if !is_valid_session_nonce(&snap.session_nonce) || &snap.session_nonce != active_nonce {
            return OwnerOutcome::deny("REVOCATION_SESSION_MISMATCH");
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
        let bound_prog = self.active_session_program_digest.as_deref().unwrap_or(&self.expected_program_digest);
        if snap.program_digest != bound_prog {
            return OwnerOutcome::deny("REVOCATION_PROGRAM_MISMATCH");
        }
        if snap.revocation_seq < self.revocation_high_water_seq {
            return OwnerOutcome::deny("REVOCATION_SEQ_ROLLBACK");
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
        self.revocation_high_water_seq = snap.revocation_seq;
        self.revocation_state = Some(VerifiedRevocationState {
            session_nonce: snap.session_nonce.clone(),
            revocation_seq: snap.revocation_seq,
            expires_at_ms: snap.expires_at_ms,
            revoked_grant_ids: set,
        });
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "REVOKE_SYNC_OK",
            session_nonce: None,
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
        let Some(active_nonce) = &self.active_session_nonce else {
            return (K3_DENY, "NO_ACTIVE_SESSION");
        };
        let Some(vk) = &self.trusted_verifying_key else {
            return (K3_UNKNOWN, "TRUSTED_KEY_UNCONFIGURED");
        };
        let Some(now_ms) = now_ms_opt else {
            return (K3_UNKNOWN, "WALL_CLOCK_UNAVAILABLE");
        };
        if !is_valid_session_nonce(&grant.session_nonce) || &grant.session_nonce != active_nonce {
            return (K3_DENY, "GRANT_SESSION_MISMATCH");
        }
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
        let bound_prog = self.active_session_program_digest.as_deref().unwrap_or(&self.expected_program_digest);
        if grant.program_digest != bound_prog {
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

        // Check current signed revocation state bound to THIS active session!
        let Some(rev) = &self.revocation_state else {
            return (K3_UNKNOWN, "REVOCATION_STATE_MISSING");
        };
        if &rev.session_nonce != active_nonce {
            return (K3_UNKNOWN, "REVOCATION_STATE_MISSING");
        }
        if rev.revocation_seq < self.revocation_high_water_seq {
            return (K3_DENY, "REVOCATION_SEQ_ROLLBACK");
        }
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
        self.total_ops_executed = self.total_ops_executed.saturating_add(1);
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

        let session_nonce = self.active_session_nonce.clone().unwrap_or_default();
        let slot = Slot {
            session_nonce,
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
            session_nonce: None,
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    fn check_live_handle(&self, handle_id: u64, handle_epoch: u64) -> Result<&Slot, OwnerOutcome> {
        let Some(active_nonce) = &self.active_session_nonce else {
            return Err(OwnerOutcome::deny("NO_ACTIVE_SESSION"));
        };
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
        if &slot.session_nonce != active_nonce {
            return Err(OwnerOutcome::deny("HANDLE_SESSION_MISMATCH"));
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
        self.total_ops_executed = self.total_ops_executed.saturating_add(1);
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
            session_nonce: None,
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: data.len(),
            erased_bytes: 0,
            erase_verified: false,
        }
    }

    pub fn read(
        &mut self,
        handle_id: u64,
        handle_epoch: u64,
        offset: usize,
        req_len: usize,
        grant: &SignedGrant,
    ) -> OwnerOutcome {
        self.read_at(handle_id, handle_epoch, offset, req_len, grant, now_unix_ms())
    }

    pub fn read_at(
        &mut self,
        handle_id: u64,
        handle_epoch: u64,
        offset: usize,
        req_len: usize,
        grant: &SignedGrant,
        now_ms_opt: Option<u64>,
    ) -> OwnerOutcome {
        self.total_ops_executed = self.total_ops_executed.saturating_add(1);
        let (owner_caller, alloc_len) = match self.check_live_handle(handle_id, handle_epoch) {
            Ok(slot) => (slot.owner_caller_id, slot.alloc_len),
            Err(outcome) => return outcome,
        };
        let (gk3, greason) = self.verify_authenticated_grant(Some(owner_caller), PERM_READ, grant, now_ms_opt);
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
        if end > alloc_len {
            return OwnerOutcome::deny("BOUNDS_OUT_OF_RANGE");
        }
        let Some(slot) = self.slots.get(&handle_id) else {
            return OwnerOutcome::deny("HANDLE_UNKNOWN");
        };
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "READ_OK",
            session_nonce: None,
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
        self.total_ops_executed = self.total_ops_executed.saturating_add(1);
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
            session_nonce: None,
            handle_id: Some(handle_id),
            handle_epoch: Some(self.owner_epoch),
            data: Vec::new(),
            written_bytes: 0,
            erased_bytes: erased_len,
            erase_verified: true,
        }
    }

    /// Explicitly scrub and verify all remaining live allocations across the entire owner.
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
        self.active_session_nonce = None;
        self.active_session_program_digest = None;
        if !all_verified {
            return OwnerOutcome::deny("SESSION_SCRUB_VERIFICATION_FAILED");
        }
        OwnerOutcome {
            k3: K3_ALLOW,
            reason: "SESSION_SCRUBBED_OK",
            session_nonce: None,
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
        g.signature_hex = to_hex(&sk.sign(payload.as_bytes()).to_bytes());
        g
    }

    fn sign_rev(sk: &SigningKey, mut r: SignedRevocationSnapshot) -> SignedRevocationSnapshot {
        let payload = canonical_revocation_payload(&r);
        r.signature_hex = to_hex(&sk.sign(payload.as_bytes()).to_bytes());
        r
    }

    fn make_grant(sk: &SigningKey, nonce: &str, grant_id: u64, caller_id: u64, perm_mask: u8, epoch: u64, now: u64) -> SignedGrant {
        sign_grant(
            sk,
            SignedGrant {
                session_nonce: nonce.to_string(),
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

    fn make_rev(sk: &SigningKey, nonce: &str, seq: u64, epoch: u64, revoked: Vec<u64>, now: u64) -> SignedRevocationSnapshot {
        sign_rev(
            sk,
            SignedRevocationSnapshot {
                session_nonce: nonce.to_string(),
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
    fn cross_session_grant_and_old_revocation_replay_refused() {
        let (sk, pk_hex) = ephemeral_key(17);
        let now = 1_700_000_000_000u64;
        let mut owner = MemoryOwner::with_config(7, 1, u64::MAX, 4096, 16, TEST_PROG.to_string(), Some(&pk_hex)).unwrap();

        // Session 1: owner generates fresh 128-bit OS-CSPRNG nonce
        let b1 = owner.begin_session();
        assert_eq!(b1.k3, K3_ALLOW);
        let n1 = b1.session_nonce.unwrap();
        assert!(is_valid_session_nonce(&n1));

        let g1 = make_grant(&sk, &n1, 50, 42, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, &n1, 1, 7, vec![], now), Some(now)).k3, K3_ALLOW);
        assert_eq!(owner.alloc_at(16, &g1, Some(now)).k3, K3_ALLOW);
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, &n1, 2, 7, vec![50], now), Some(now)).k3, K3_ALLOW);
        let end1 = owner.end_session(&n1);
        assert_eq!(end1.k3, K3_ALLOW);
        assert_eq!(end1.erased_bytes, 16);
        assert!(end1.erase_verified);

        // Session 2 on SAME shared owner generates a DISTINCT OS-CSPRNG nonce
        let b2 = owner.begin_session();
        assert_eq!(b2.k3, K3_ALLOW);
        let n2 = b2.session_nonce.unwrap();
        assert_ne!(n1, n2);

        // Older rev seq=1 (< high-water 2) refused; Session 1's rev (bound to n1) refused
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, &n2, 1, 7, vec![], now), Some(now)).reason, "REVOCATION_SEQ_ROLLBACK");
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, &n1, 3, 7, vec![], now), Some(now)).reason, "REVOCATION_SESSION_MISMATCH");
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, &n2, 2, 7, vec![50], now), Some(now)).k3, K3_ALLOW);
        // Replaying Session 1's grant g1 in Session 2 refused
        assert_eq!(owner.alloc_at(16, &g1, Some(now)).reason, "GRANT_SESSION_MISMATCH");
        let g2 = make_grant(&sk, &n2, 51, 42, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        assert_eq!(owner.alloc_at(8, &g2, Some(now)).handle_id, Some(2));
    }

    #[test]
    fn non_wrapping_64bit_handles_refuse_exhaustion_at_u64_max() {
        let (sk, pk_hex) = ephemeral_key(11);
        let now = 1_700_000_000_000u64;
        let mut owner = MemoryOwner::with_config(7, u64::MAX - 1, u64::MAX, 4096, 8, TEST_PROG.to_string(), Some(&pk_hex)).unwrap();
        let n1 = owner.begin_session().session_nonce.unwrap();
        assert_eq!(owner.sync_revocation_at(&make_rev(&sk, &n1, 1, 7, vec![], now), Some(now)).k3, K3_ALLOW);

        let g = make_grant(&sk, &n1, 1, 101, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        assert_eq!(owner.alloc_at(16, &g, Some(now)).handle_id, Some(u64::MAX - 1));
        assert_eq!(owner.alloc_at(16, &g, Some(now)).handle_id, Some(u64::MAX));
        assert_eq!(owner.alloc_at(16, &g, Some(now)).reason, "HANDLE_COUNTER_EXHAUSTED");
    }

    #[test]
    fn unconfigured_trusted_key_withholds_all_operations() {
        let (sk, _) = ephemeral_key(33);
        let now = 1_700_000_000_000u64;
        let mut owner = MemoryOwner::with_config(1, 1, u64::MAX, 4096, 8, TEST_PROG.to_string(), None).unwrap();
        let n1 = owner.begin_session().session_nonce.unwrap();
        let g = make_grant(&sk, &n1, 1, 7, PERM_READ | PERM_WRITE | PERM_FREE, 1, now);
        let a = owner.alloc_at(8, &g, Some(now));
        assert_eq!(a.k3, K3_UNKNOWN);
        assert_eq!(a.reason, "TRUSTED_KEY_UNCONFIGURED");
    }

    #[test]
    fn multi_program_sessions_enforce_strict_per_session_program_binding() {
        let (sk, pk_hex) = ephemeral_key(44);
        let now = 1_700_000_000_000u64;
        let prog_b = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
        let mut owner = MemoryOwner::with_config(7, 1, u64::MAX, 4096, 16, TEST_PROG.to_string(), Some(&pk_hex)).unwrap();

        // Session bound to prog_b refuses TEST_PROG grant and accepts prog_b grant
        let b1 = owner.begin_session_for_program(Some(prog_b));
        assert_eq!(b1.k3, K3_ALLOW);
        let n1 = b1.session_nonce.unwrap();

        let mut rev_b = make_rev(&sk, &n1, 1, 7, vec![], now);
        rev_b.program_digest = prog_b.to_string();
        let rev_payload = canonical_revocation_payload(&rev_b);
        rev_b.signature_hex = to_hex(&sk.sign(rev_payload.as_bytes()).to_bytes());
        assert_eq!(owner.sync_revocation_at(&rev_b, Some(now)).k3, K3_ALLOW);

        let g_wrong = make_grant(&sk, &n1, 1, 10, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        assert_eq!(owner.alloc_at(16, &g_wrong, Some(now)).reason, "GRANT_PROGRAM_MISMATCH");

        let mut g_b = make_grant(&sk, &n1, 2, 10, PERM_READ | PERM_WRITE | PERM_FREE, 7, now);
        g_b.program_digest = prog_b.to_string();
        let g_payload = canonical_grant_payload(&g_b);
        g_b.signature_hex = to_hex(&sk.sign(g_payload.as_bytes()).to_bytes());
        assert_eq!(owner.alloc_at(16, &g_b, Some(now)).k3, K3_ALLOW);

        let end = owner.end_session(&n1);
        assert_eq!(end.erased_bytes, 16);
        assert!(end.erase_verified);
    }

    #[test]
    fn rfc4231_hmac_sha256_test_vectors() {
        // RFC 4231 Test Case 1
        let k1 = [0x0bu8; 20];
        let d1 = b"Hi There";
        assert_eq!(
            hmac_sha256_hex(&k1, d1),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
        // RFC 4231 Test Case 2
        assert_eq!(
            hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?"),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    #[test]
    fn ipc_authenticated_frames_reject_tamper_replay_reorder_and_direction_swap() {
        let mut sk = derive_ipc_session_key(
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "11111111111111111111111111111111",
            "22222222222222222222222222222222",
        );
        let f1 = format_ipc_frame(&sk, "c2s", 1, "STATS");
        assert_eq!(verify_ipc_frame(&sk, "c2s", 1, &f1), Ok("STATS"));
        // Replay seq 1 when seq 2 expected -> rejected
        assert_eq!(verify_ipc_frame(&sk, "c2s", 2, &f1), Err("IPC_FRAME_REPLAY_OR_REORDER"));
        // Reorder: seq 3 when seq 2 expected -> rejected
        let f3 = format_ipc_frame(&sk, "c2s", 3, "STATS");
        assert_eq!(verify_ipc_frame(&sk, "c2s", 2, &f3), Err("IPC_FRAME_REPLAY_OR_REORDER"));
        // Tamper payload -> rejected
        let tampered = f1.replace("STATS", "STATX");
        assert_eq!(verify_ipc_frame(&sk, "c2s", 1, &tampered), Err("IPC_FRAME_AUTH_FAILED"));
        // Direction reflection (c2s frame replayed as s2c) -> rejected
        assert_eq!(verify_ipc_frame(&sk, "s2c", 1, &f1), Err("IPC_FRAME_AUTH_FAILED"));
        // Unauthenticated raw line -> rejected
        assert_eq!(verify_ipc_frame(&sk, "c2s", 1, "STATS"), Err("IPC_FRAME_MALFORMED"));
        scrub_bytes(&mut sk);
    }
}
