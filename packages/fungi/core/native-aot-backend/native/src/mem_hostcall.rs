//! Slice 104: Checked Cranelift Native AOT CapPtr/SecretBuf Hostcall Bridge
//!
//! Routes ALL native compiled memory operations through the SINGLE shared Rust MemoryOwner
//! over a loopback-only (127.0.0.1) mutually-authenticated SHA-256 challenge-response IPC
//! connection. Zero fallback to a separate MemoryOwner: if the shared owner is unavailable
//! or fails mutual authentication, execution fails closed (-1 DENY).
//! Also enforces runtime thermal monitoring (matching compile_and_run, including direct CLI
//! invocation) with cooperative stop and unconditional verified M05 erasure on every exit.

use crate::codegen::{compile_flow_cranelift, CRANELIFT_VERSION};
use crate::ir::{is_valid_hex_len, parse_module, validate_module};
use crate::thermal::{verify_passive_thermal_reading, TrustedThermalConfig};
use crate::trampoline::run_native_code_wx_with_hostcall;
use galerina_memory_owner::{
    compute_ipc_auth_mac, constant_time_eq_str, derive_ipc_session_key, format_ipc_frame,
    generate_os_session_nonce, scrub_bytes, verify_ipc_frame, SignedGrant,
    SignedRevocationSnapshot, K3_ALLOW, K3_DENY, K3_UNKNOWN,
};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::net::TcpStream;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

pub const OP_ALLOC_SECRET: i64 = 1;
pub const OP_WRITE_I32: i64 = 2;
pub const OP_READ_I32: i64 = 3;
pub const OP_FREE_ERASE: i64 = 4;

const K3_TAG_ALLOW: u64 = 0x0000_0001_0000_0000;
const K3_TAG_UNKNOWN: u64 = 0x0000_0000_0000_0000;
const K3_TAG_DENY: u64 = 0x0000_0002_0000_0000;

#[inline]
fn pack_hostcall_k3(k3: i8, payload: u32) -> i64 {
    let tag = match k3 {
        K3_ALLOW => K3_TAG_ALLOW,
        K3_UNKNOWN => K3_TAG_UNKNOWN,
        _ => K3_TAG_DENY,
    };
    (tag | (payload as u64)) as i64
}

fn is_strict_loopback_addr(addr: &str) -> bool {
    let Some(port_str) = addr.strip_prefix("127.0.0.1:") else {
        return false;
    };
    matches!(port_str.parse::<u16>(), Ok(p) if p > 0)
}

fn encode_hex_bytes(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn decode_hex_bytes(hex: &str) -> Option<Vec<u8>> {
    if hex.len() % 2 != 0 {
        return None;
    }
    let b = hex.as_bytes();
    let mut out = Vec::with_capacity(b.len() / 2);
    let mut i = 0;
    while i < b.len() {
        let hi = (b[i] as char).to_digit(16)?;
        let lo = (b[i + 1] as char).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
        i += 2;
    }
    Some(out)
}

fn scrub_string(s: &mut String) {
    let mut v = std::mem::take(s).into_bytes();
    scrub_bytes(&mut v);
}

fn format_grant_tsv(g: &SignedGrant) -> String {
    format!(
        "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
        g.session_nonce,
        g.grant_id,
        g.caller_id,
        g.perm_mask,
        g.grant_epoch,
        g.program_digest,
        g.issued_at_ms,
        g.expires_at_ms,
        g.effect_auth,
        g.signature_hex,
        if g.self_pubkey_present { 1 } else { 0 },
        if g.evidence { 1 } else { 0 },
    )
}

fn format_rev_tsv(r: &SignedRevocationSnapshot) -> String {
    let ids = if r.revoked_grant_ids.is_empty() {
        "-".to_string()
    } else {
        r.revoked_grant_ids
            .iter()
            .map(|id| id.to_string())
            .collect::<Vec<_>>()
            .join(",")
    };
    format!(
        "REVOKE_SYNC\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
        r.session_nonce,
        r.revocation_seq,
        r.revocation_epoch,
        r.program_digest,
        r.issued_at_ms,
        r.expires_at_ms,
        ids,
        r.signature_hex,
        if r.evidence { 1 } else { 0 },
    )
}

struct SharedOwnerIpcClient {
    addr: String,
    reader: BufReader<TcpStream>,
    writer: TcpStream,
    session_key: [u8; 32],
    c2s_seq: u64,
    s2c_seq: u64,
}

impl Drop for SharedOwnerIpcClient {
    fn drop(&mut self) {
        scrub_bytes(&mut self.session_key);
    }
}

impl SharedOwnerIpcClient {
    fn connect_mutually_authenticated(addr: &str, token: &str) -> Result<Self, (i32, String)> {
        if !is_strict_loopback_addr(addr) {
            return Err((-1, "SHARED_MEMORY_OWNER_NON_LOOPBACK_REFUSED".to_string()));
        }
        if !is_valid_hex_len(token, 64) {
            return Err((-1, "SHARED_MEMORY_OWNER_IPC_TOKEN_INVALID".to_string()));
        }
        let stream = TcpStream::connect(addr)
            .map_err(|_| (-1, "SHARED_MEMORY_OWNER_UNAVAILABLE".to_string()))?;
        let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
        let writer = stream
            .try_clone()
            .map_err(|_| (-1, "SHARED_MEMORY_OWNER_UNAVAILABLE".to_string()))?;
        let mut client = Self {
            addr: addr.to_string(),
            reader: BufReader::new(stream),
            writer,
            session_key: [0u8; 32],
            c2s_seq: 1,
            s2c_seq: 1,
        };

        // Step 1: Send fresh OS-CSPRNG client nonce (token NEVER sent in plaintext)
        let client_nonce = generate_os_session_nonce()
            .map_err(|r| (0, format!("IPC_CLIENT_NONCE_ERROR: {}", r)))?;
        let challenge = client.send_raw_line(&format!("AUTH_INIT\t{}", client_nonce))?;
        let c_k3 = challenge.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1);
        let c_reason = challenge.get("reason").and_then(|v| v.as_str()).unwrap_or("");
        if c_k3 != 1 || c_reason != "IPC_CHALLENGE" {
            return Err((-1, "IPC_SERVER_AUTH_FAILED".to_string()));
        }
        let server_nonce = challenge
            .get("server_nonce")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let server_mac = challenge
            .get("server_mac")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let expected_server_mac = compute_ipc_auth_mac("server", token, &client_nonce, server_nonce);
        // Step 2: Verify server identity BEFORE sending client proof or any secret!
        if server_nonce.len() != 32 || !constant_time_eq_str(server_mac, &expected_server_mac) {
            return Err((-1, "IPC_SERVER_AUTH_FAILED".to_string()));
        }

        // Step 3: Send client MAC proof
        let client_mac = compute_ipc_auth_mac("client", token, &client_nonce, server_nonce);
        let ok_resp = client.send_raw_line(&format!("AUTH_PROOF\t{}", client_mac))?;
        let o_k3 = ok_resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1);
        let o_reason = ok_resp.get("reason").and_then(|v| v.as_str()).unwrap_or("");
        if o_k3 != 1 || o_reason != "IPC_AUTH_OK" {
            return Err((-1, "IPC_CLIENT_AUTH_FAILED".to_string()));
        }
        client.session_key = derive_ipc_session_key(token, &client_nonce, server_nonce);
        Ok(client)
    }

    /// Send an authenticated c2s frame (HMAC-SHA256 + monotonic seq) and verify the s2c response frame.
    fn send_authenticated_cmd(&mut self, payload: &str) -> Result<Value, (i32, String)> {
        let mut frame = format_ipc_frame(&self.session_key, "c2s", self.c2s_seq, payload);
        self.c2s_seq = self.c2s_seq.saturating_add(1);
        let write_ok = writeln!(self.writer, "{}", frame).is_ok() && self.writer.flush().is_ok();
        scrub_string(&mut frame);
        if !write_ok {
            return Err((-1, "SHARED_MEMORY_OWNER_IPC_IO_ERROR".to_string()));
        }
        let mut resp = String::new();
        match self.reader.read_line(&mut resp) {
            Ok(0) | Err(_) => {
                scrub_string(&mut resp);
                Err((-1, "SHARED_MEMORY_OWNER_IPC_DISCONNECTED".to_string()))
            }
            Ok(_) => {
                let parsed = match verify_ipc_frame(&self.session_key, "s2c", self.s2c_seq, resp.trim()) {
                    Ok(inner_json) => {
                        self.s2c_seq = self.s2c_seq.saturating_add(1);
                        serde_json::from_str::<Value>(inner_json)
                            .map_err(|_| (-1, "SHARED_MEMORY_OWNER_IPC_MALFORMED_JSON".to_string()))
                    }
                    Err(reason) => Err((-1, reason.to_string())),
                };
                scrub_string(&mut resp);
                parsed
            }
        }
    }

    fn send_raw_line(&mut self, line: &str) -> Result<Value, (i32, String)> {
        if writeln!(self.writer, "{}", line).is_err() || self.writer.flush().is_err() {
            return Err((-1, "SHARED_MEMORY_OWNER_IPC_IO_ERROR".to_string()));
        }
        let mut resp = String::new();
        match self.reader.read_line(&mut resp) {
            Ok(0) | Err(_) => {
                scrub_string(&mut resp);
                Err((-1, "SHARED_MEMORY_OWNER_IPC_DISCONNECTED".to_string()))
            }
            Ok(_) => {
                let parsed = serde_json::from_str::<Value>(resp.trim())
                    .map_err(|_| (-1, "SHARED_MEMORY_OWNER_IPC_MALFORMED_JSON".to_string()));
                scrub_string(&mut resp);
                parsed
            }
        }
    }
}

struct ActiveMemCtx {
    ipc: SharedOwnerIpcClient,
    grant: SignedGrant,
    owner_epoch: u64,
    ops_executed: u64,
    last_refusal: Option<(i8, String)>,
    stop_requested: Arc<AtomicBool>,
    stop_verdict: Arc<AtomicI32>,
}

thread_local! {
    static ACTIVE_MEM_CTX: RefCell<Option<ActiveMemCtx>> = const { RefCell::new(None) };
}

/// Checked extern "C" hostcall invoked directly from Cranelift-compiled x86-64 code.
/// Routes every CapPtr/SecretBuf op over mutually-authenticated loopback IPC to the SINGLE
/// shared Rust MemoryOwner, checking cooperative thermal stop before every operation and
/// explicitly scrubbing all temporary secret buffers before returning.
pub extern "C" fn galerina_cap_mem_hostcall(op: i64, a0: i64, a1: i64, a2: i64) -> i64 {
    ACTIVE_MEM_CTX.with(|cell| {
        let mut borrow = cell.borrow_mut();
        let Some(ctx) = borrow.as_mut() else {
            return pack_hostcall_k3(K3_DENY, 0);
        };
        if ctx.stop_requested.load(Ordering::SeqCst) {
            let sv = ctx.stop_verdict.load(Ordering::SeqCst);
            let k3 = if sv == 0 { K3_UNKNOWN } else { K3_DENY };
            ctx.last_refusal = Some((k3, "RUNTIME_THERMAL_COOPERATIVE_STOP".to_string()));
            return pack_hostcall_k3(k3, 0);
        }
        ctx.ops_executed = ctx.ops_executed.saturating_add(1);
        let grant_tsv = format_grant_tsv(&ctx.grant);

        match op {
            OP_ALLOC_SECRET => {
                if a0 <= 0 || a0 > (1024 * 1024) {
                    ctx.last_refusal = Some((K3_DENY, "HOSTCALL_ALLOC_INVALID_SIZE".to_string()));
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let cmd = format!("ALLOC\t{}\t{}", a0 as usize, grant_tsv);
                match ctx.ipc.send_authenticated_cmd(&cmd) {
                    Ok(resp) => {
                        let k3 = resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1) as i8;
                        let reason = resp.get("reason").and_then(|v| v.as_str()).unwrap_or("IPC_ERR");
                        if k3 == K3_ALLOW {
                            if let Ok(hid) = parse_u64_field(&resp, "handle_id") {
                                if hid <= u32::MAX as u64 {
                                    return pack_hostcall_k3(K3_ALLOW, hid as u32);
                                }
                            }
                            ctx.last_refusal = Some((K3_DENY, "HOSTCALL_HANDLE_OVERFLOW".to_string()));
                            return pack_hostcall_k3(K3_DENY, 0);
                        }
                        ctx.last_refusal = Some((k3, reason.to_string()));
                        pack_hostcall_k3(k3, 0)
                    }
                    Err((_, r)) => {
                        ctx.last_refusal = Some((K3_DENY, r));
                        pack_hostcall_k3(K3_DENY, 0)
                    }
                }
            }
            OP_WRITE_I32 => {
                if a0 <= 0 || a1 < 0 {
                    ctx.last_refusal = Some((K3_DENY, "HOSTCALL_WRITE_INVALID_ARGS".to_string()));
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let mut val_bytes = (a2 as i32).to_le_bytes();
                let mut hex_data = encode_hex_bytes(&val_bytes);
                scrub_bytes(&mut val_bytes);
                let mut cmd = format!(
                    "WRITE\t{}\t{}\t{}\t{}\t{}",
                    a0 as u64, ctx.owner_epoch, a1 as usize, hex_data, grant_tsv
                );
                scrub_string(&mut hex_data);
                let res = ctx.ipc.send_authenticated_cmd(&cmd);
                scrub_string(&mut cmd);
                match res {
                    Ok(resp) => {
                        let k3 = resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1) as i8;
                        let reason = resp.get("reason").and_then(|v| v.as_str()).unwrap_or("IPC_ERR");
                        if k3 == K3_ALLOW {
                            let wb = resp.get("written_bytes").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                            return pack_hostcall_k3(K3_ALLOW, wb);
                        }
                        ctx.last_refusal = Some((k3, reason.to_string()));
                        pack_hostcall_k3(k3, 0)
                    }
                    Err((_, r)) => {
                        ctx.last_refusal = Some((K3_DENY, r));
                        pack_hostcall_k3(K3_DENY, 0)
                    }
                }
            }
            OP_READ_I32 => {
                if a0 <= 0 || a1 < 0 {
                    ctx.last_refusal = Some((K3_DENY, "HOSTCALL_READ_INVALID_ARGS".to_string()));
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let cmd = format!(
                    "READ\t{}\t{}\t{}\t4\t{}",
                    a0 as u64, ctx.owner_epoch, a1 as usize, grant_tsv
                );
                match ctx.ipc.send_authenticated_cmd(&cmd) {
                    Ok(resp) => {
                        let k3 = resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1) as i8;
                        let reason = resp.get("reason").and_then(|v| v.as_str()).unwrap_or("IPC_ERR");
                        if k3 == K3_ALLOW {
                            if let Some(hex_str) = resp.get("data_hex").and_then(|v| v.as_str()) {
                                if let Some(mut raw) = decode_hex_bytes(hex_str) {
                                    if raw.len() == 4 {
                                        let v = i32::from_le_bytes([raw[0], raw[1], raw[2], raw[3]]);
                                        scrub_bytes(&mut raw);
                                        return pack_hostcall_k3(K3_ALLOW, v as u32);
                                    }
                                    scrub_bytes(&mut raw);
                                }
                            }
                        }
                        ctx.last_refusal = Some((k3, reason.to_string()));
                        pack_hostcall_k3(k3, 0)
                    }
                    Err((_, r)) => {
                        ctx.last_refusal = Some((K3_DENY, r));
                        pack_hostcall_k3(K3_DENY, 0)
                    }
                }
            }
            OP_FREE_ERASE => {
                if a0 <= 0 {
                    ctx.last_refusal = Some((K3_DENY, "HOSTCALL_FREE_INVALID_HANDLE".to_string()));
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let cmd = format!("FREE\t{}\t{}\t{}", a0 as u64, ctx.owner_epoch, grant_tsv);
                match ctx.ipc.send_authenticated_cmd(&cmd) {
                    Ok(resp) => {
                        let k3 = resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1) as i8;
                        let reason = resp.get("reason").and_then(|v| v.as_str()).unwrap_or("IPC_ERR");
                        if k3 == K3_ALLOW {
                            let eb = resp.get("erased_bytes").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                            return pack_hostcall_k3(K3_ALLOW, eb);
                        }
                        ctx.last_refusal = Some((k3, reason.to_string()));
                        pack_hostcall_k3(k3, 0)
                    }
                    Err((_, r)) => {
                        ctx.last_refusal = Some((K3_DENY, r));
                        pack_hostcall_k3(K3_DENY, 0)
                    }
                }
            }
            _ => {
                ctx.last_refusal = Some((K3_DENY, "HOSTCALL_UNKNOWN_OP".to_string()));
                pack_hostcall_k3(K3_DENY, 0)
            }
        }
    })
}

fn parse_u64_field(obj: &Value, key: &str) -> Result<u64, String> {
    match obj.get(key) {
        Some(Value::Number(n)) => n.as_u64().ok_or_else(|| format!("invalid u64 field {}", key)),
        Some(Value::String(s)) => s.parse::<u64>().map_err(|_| format!("invalid u64 string {}", key)),
        _ => Err(format!("missing u64 field {}", key)),
    }
}

fn parse_rev_from_json(v: &Value) -> Result<SignedRevocationSnapshot, String> {
    let mut ids = Vec::new();
    if let Some(arr) = v.get("revoked_grant_ids").and_then(|x| x.as_array()) {
        for el in arr {
            let id = match el {
                Value::Number(n) => n.as_u64().ok_or("invalid revoked_grant_id")?,
                Value::String(s) => s.parse::<u64>().map_err(|_| "invalid revoked_grant_id")?,
                _ => return Err("invalid revoked_grant_id".to_string()),
            };
            ids.push(id);
        }
    }
    Ok(SignedRevocationSnapshot {
        session_nonce: v.get("session_nonce").and_then(|x| x.as_str()).ok_or("missing session_nonce")?.to_string(),
        revocation_seq: parse_u64_field(v, "revocation_seq")?,
        revocation_epoch: parse_u64_field(v, "revocation_epoch")?,
        program_digest: v.get("program_digest").and_then(|x| x.as_str()).ok_or("missing program_digest")?.to_string(),
        issued_at_ms: parse_u64_field(v, "issued_at_ms")?,
        expires_at_ms: parse_u64_field(v, "expires_at_ms")?,
        revoked_grant_ids: ids,
        signature_hex: v.get("signature_hex").and_then(|x| x.as_str()).ok_or("missing signature_hex")?.to_string(),
        evidence: v.get("evidence").and_then(|x| x.as_bool()).unwrap_or(false),
    })
}

fn parse_grant_from_json(v: &Value) -> Result<SignedGrant, String> {
    Ok(SignedGrant {
        session_nonce: v.get("session_nonce").and_then(|x| x.as_str()).ok_or("missing session_nonce")?.to_string(),
        grant_id: parse_u64_field(v, "grant_id")?,
        caller_id: parse_u64_field(v, "caller_id")?,
        perm_mask: parse_u64_field(v, "perm_mask")? as u8,
        grant_epoch: parse_u64_field(v, "grant_epoch")?,
        program_digest: v.get("program_digest").and_then(|x| x.as_str()).ok_or("missing program_digest")?.to_string(),
        issued_at_ms: parse_u64_field(v, "issued_at_ms")?,
        expires_at_ms: parse_u64_field(v, "expires_at_ms")?,
        effect_auth: v.get("effect_auth").and_then(|x| x.as_i64()).unwrap_or(0) as i8,
        signature_hex: v.get("signature_hex").and_then(|x| x.as_str()).ok_or("missing signature_hex")?.to_string(),
        evidence: v.get("evidence").and_then(|x| x.as_bool()).unwrap_or(false),
        self_pubkey_present: v.get("self_pubkey_present").and_then(|x| x.as_bool()).unwrap_or(false),
    })
}

fn emit_json(v: &Value) {
    let stdout = io::stdout();
    let mut out = stdout.lock();
    let _ = writeln!(out, "{}", v);
    let _ = out.flush();
}

pub struct CapMemThermalSupervisorOpts {
    pub thermal_feed_file: Option<String>,
    pub stop_signal_file: Option<String>,
    pub supervisor_poll_ms: u64,
}

fn check_thermal_sample(
    sample: Option<&Value>,
    thermal_config: &TrustedThermalConfig,
) -> (i32, String) {
    match verify_passive_thermal_reading(sample, true, thermal_config) {
        Ok(_) => (1, "THERMAL_OK".to_string()),
        Err(e) => (e.k3_verdict(), e.message().to_string()),
    }
}

/// Interactive 2-step stdin/stdout --cap-mem-session CLI:
/// - Connects to the SINGLE shared Rust MemoryOwner over mutually-authenticated loopback IPC
///   (GALERINA_MEMORY_OWNER_IPC_ADDR + GALERINA_MEMORY_OWNER_IPC_TOKEN). ZERO local fallback!
/// - Enforces pre-execution, continuous runtime-thread, and post-execution thermal supervision
///   (matching compile_and_run, including direct invocation), with cooperative stop & M05 erasure.
pub fn run_cap_mem_session_cli(
    thermal_config: &TrustedThermalConfig,
    sup_opts: &CapMemThermalSupervisorOpts,
) -> i32 {
    let stdin = io::stdin();
    let mut lines = stdin.lock().lines();

    let Some(Ok(line1)) = lines.next() else {
        emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": "MISSING_STEP1_REQUEST" }));
        return 1;
    };
    let req: Value = match serde_json::from_str(&line1) {
        Ok(v) => v,
        Err(e) => {
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": format!("STEP1_JSON_ERROR: {}", e) }));
            return 1;
        }
    };

    // Mandatory pre-execution passive thermal check (same default policy as compile_and_run)
    let thermal_reading = req.get("thermal_reading");
    let (pre_k3, pre_reason) = check_thermal_sample(thermal_reading, thermal_config);
    if pre_k3 != 1 {
        emit_json(&json!({
            "ok": false,
            "k3_verdict": pre_k3,
            "rust_self_supervised": true,
            "thermal_verdict": pre_k3,
            "error": format!("THERMAL_PRECHECK_BLOCKED: {}", pre_reason),
        }));
        return 1;
    }

    // Connect to the SINGLE shared Rust MemoryOwner over mutually-authenticated loopback IPC.
    // ZERO fallback to a local MemoryOwner!
    let ipc_addr = match std::env::var("GALERINA_MEMORY_OWNER_IPC_ADDR") {
        Ok(s) if !s.trim().is_empty() => s.trim().to_string(),
        _ => {
            emit_json(&json!({
                "ok": false,
                "k3_verdict": -1,
                "shared_owner_ipc": false,
                "error": "SHARED_MEMORY_OWNER_UNAVAILABLE: GALERINA_MEMORY_OWNER_IPC_ADDR not set (no fallback to separate owner)",
            }));
            return 1;
        }
    };
    let mut ipc_token = match std::env::var("GALERINA_MEMORY_OWNER_IPC_TOKEN") {
        Ok(s) if !s.trim().is_empty() => s.trim().to_string(),
        _ => {
            emit_json(&json!({
                "ok": false,
                "k3_verdict": -1,
                "shared_owner_ipc": false,
                "error": "SHARED_MEMORY_OWNER_UNAVAILABLE: GALERINA_MEMORY_OWNER_IPC_TOKEN not set (no fallback to separate owner)",
            }));
            return 1;
        }
    };
    let mut ipc = match SharedOwnerIpcClient::connect_mutually_authenticated(&ipc_addr, &ipc_token) {
        Ok(c) => {
            scrub_string(&mut ipc_token);
            c
        }
        Err((k3, reason)) => {
            scrub_string(&mut ipc_token);
            emit_json(&json!({
                "ok": false,
                "k3_verdict": k3,
                "shared_owner_ipc": false,
                "error": reason,
            }));
            return 1;
        }
    };

    let flow_name = match req.get("flow_name").and_then(|v| v.as_str()) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => {
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": "MISSING_FLOW_NAME" }));
            return 1;
        }
    };
    let module_val = match req.get("module") {
        Some(m) => m,
        None => {
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": "MISSING_MODULE" }));
            return 1;
        }
    };
    let module = match parse_module(module_val) {
        Ok(m) => m,
        Err(e) => {
            emit_json(&json!({ "ok": false, "k3_verdict": e.k3_verdict(), "error": e.message() }));
            return 1;
        }
    };
    let validated = match validate_module(&module) {
        Ok(v) => v,
        Err(e) => {
            emit_json(&json!({ "ok": false, "k3_verdict": e.k3_verdict(), "error": e.message() }));
            return 1;
        }
    };
    let compiled = match compile_flow_cranelift(&module, &validated, &flow_name, None, "speed") {
        Ok(c) => c,
        Err(e) => {
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": e }));
            return 1;
        }
    };

    // Strict validation of vectors BEFORE starting session (no silent 0 or i32 truncation)
    let raw_vectors = match req.get("vectors").and_then(|v| v.as_array()) {
        Some(arr) if !arr.is_empty() => arr,
        _ => {
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": "MISSING_OR_EMPTY_VECTORS" }));
            return 1;
        }
    };
    let mut parsed_vectors: Vec<(i64, Vec<i32>)> = Vec::with_capacity(raw_vectors.len());
    for (idx, vec_item) in raw_vectors.iter().enumerate() {
        let fuel = match vec_item.get("fuel") {
            None => 10_000i64,
            Some(Value::Number(n)) => match n.as_i64() {
                Some(f) if (1..=10_000_000).contains(&f) => f,
                _ => {
                    emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": format!("INVALID_VECTOR_FUEL at index {}", idx) }));
                    return 1;
                }
            },
            Some(_) => {
                emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": format!("INVALID_VECTOR_FUEL_TYPE at index {}", idx) }));
                return 1;
            }
        };
        let args_arr = match vec_item.get("args").and_then(|v| v.as_array()) {
            Some(a) if a.len() <= 4 => a,
            _ => {
                emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": format!("INVALID_VECTOR_ARGS at index {}", idx) }));
                return 1;
            }
        };
        let mut args: Vec<i32> = Vec::with_capacity(args_arr.len());
        for (a_idx, a_val) in args_arr.iter().enumerate() {
            let Some(raw_i64) = a_val.as_i64() else {
                emit_json(&json!({
                    "ok": false,
                    "k3_verdict": -1,
                    "error": format!("INVALID_VECTOR_ARG_NOT_INT at vector {} arg {}", idx, a_idx),
                }));
                return 1;
            };
            if raw_i64 < i32::MIN as i64 || raw_i64 > i32::MAX as i64 {
                emit_json(&json!({
                    "ok": false,
                    "k3_verdict": -1,
                    "error": format!("INVALID_VECTOR_ARG_OUT_OF_I32_RANGE at vector {} arg {}", idx, a_idx),
                }));
                return 1;
            }
            args.push(raw_i64 as i32);
        }
        parsed_vectors.push((fuel, args));
    }

    // Begin session on the SINGLE shared Rust MemoryOwner bound to THIS compiled code_sha256!
    let begin_resp = match ipc.send_authenticated_cmd(&format!("BEGIN_SESSION_FOR_PROGRAM\t{}", compiled.code_sha256)) {
        Ok(v) => v,
        Err((k3, r)) => {
            emit_json(&json!({ "ok": false, "k3_verdict": k3, "error": r }));
            return 1;
        }
    };
    let b_k3 = begin_resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1);
    let session_nonce = match begin_resp.get("session_nonce").and_then(|v| v.as_str()) {
        Some(n) if b_k3 == 1 => n.to_string(),
        _ => {
            emit_json(&json!({
                "ok": false,
                "k3_verdict": b_k3,
                "error": begin_resp.get("reason").and_then(|v| v.as_str()).unwrap_or("BEGIN_SESSION_FAILED"),
            }));
            return 1;
        }
    };
    let owner_epoch = parse_u64_field(&begin_resp, "handle_epoch").unwrap_or(1);

    // Emit Step-1 session ready with owner-generated OS-CSPRNG nonce & exact compiled code_sha256
    emit_json(&json!({
        "phase": "SESSION_READY",
        "k3_verdict": 1,
        "session_nonce": session_nonce,
        "code_sha256": compiled.code_sha256,
        "owner_epoch": owner_epoch,
        "shared_owner_ipc": true,
        "shared_owner_addr": ipc.addr,
        "cranelift_version": CRANELIFT_VERSION,
    }));

    // Step 2: Receive signed revocation snapshot & signed grant bound to (session_nonce, code_sha256)
    let auth_line = match lines.next() {
        Some(Ok(l)) => l,
        _ => {
            let end = ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce)).ok();
            let ev = end.as_ref().and_then(|v| v.get("erase_verified")).and_then(|v| v.as_bool()).unwrap_or(false);
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": "MISSING_STEP2_AUTH", "erase_verified": ev }));
            return 1;
        }
    };
    let auth_val: Value = match serde_json::from_str(&auth_line) {
        Ok(v) => v,
        Err(e) => {
            let end = ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce)).ok();
            let ev = end.as_ref().and_then(|v| v.get("erase_verified")).and_then(|v| v.as_bool()).unwrap_or(false);
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": format!("STEP2_JSON_ERROR: {}", e), "erase_verified": ev }));
            return 1;
        }
    };
    let rev = match auth_val.get("revocation").ok_or("missing revocation".to_string()).and_then(parse_rev_from_json) {
        Ok(r) => r,
        Err(e) => {
            let end = ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce)).ok();
            let ev = end.as_ref().and_then(|v| v.get("erase_verified")).and_then(|v| v.as_bool()).unwrap_or(false);
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": e, "erase_verified": ev }));
            return 1;
        }
    };
    let grant = match auth_val.get("grant").ok_or("missing grant".to_string()).and_then(parse_grant_from_json) {
        Ok(g) => g,
        Err(e) => {
            let end = ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce)).ok();
            let ev = end.as_ref().and_then(|v| v.get("erase_verified")).and_then(|v| v.as_bool()).unwrap_or(false);
            emit_json(&json!({ "ok": false, "k3_verdict": -1, "error": e, "erase_verified": ev }));
            return 1;
        }
    };

    // Sync signed revocation snapshot on the SINGLE shared Rust MemoryOwner
    let sync_resp = match ipc.send_authenticated_cmd(&format_rev_tsv(&rev)) {
        Ok(v) => v,
        Err((k3, r)) => {
            let _ = ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce));
            emit_json(&json!({ "ok": false, "k3_verdict": k3, "error": r }));
            return 1;
        }
    };
    let sync_k3 = sync_resp.get("k3").and_then(|v| v.as_i64()).unwrap_or(-1);
    if sync_k3 != 1 {
        let end = ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce)).ok();
        let ev = end.as_ref().and_then(|v| v.get("erase_verified")).and_then(|v| v.as_bool()).unwrap_or(false);
        let eb = end.as_ref().and_then(|v| v.get("erased_bytes")).and_then(|v| v.as_u64()).unwrap_or(0);
        emit_json(&json!({
            "ok": false,
            "k3_verdict": sync_k3,
            "error": sync_resp.get("reason").and_then(|v| v.as_str()).unwrap_or("REVOKE_SYNC_REFUSED"),
            "erase_verified": ev,
            "erased_bytes": eb,
            "shared_owner_ipc": true,
        }));
        return 1;
    }

    // Spawn Rust runtime thermal supervisor thread (matching compile_and_run!)
    let stop_requested = Arc::new(AtomicBool::new(false));
    let stop_verdict = Arc::new(AtomicI32::new(1));
    let stop_reason: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let monitor_done = Arc::new(AtomicBool::new(false));
    let supervisor_polls = Arc::new(AtomicUsize::new(0));

    let poll_ms = sup_opts.supervisor_poll_ms.clamp(5, 5000);
    let mon_handle = {
        let sr = Arc::clone(&stop_requested);
        let sv = Arc::clone(&stop_verdict);
        let srs = Arc::clone(&stop_reason);
        let md = Arc::clone(&monitor_done);
        let polls = Arc::clone(&supervisor_polls);
        let feed_file = sup_opts.thermal_feed_file.clone();
        let stop_file = sup_opts.stop_signal_file.clone();
        let t_cfg = thermal_config.clone();
        let initial_reading = thermal_reading.cloned();
        thread::spawn(move || {
            loop {
                polls.fetch_add(1, Ordering::SeqCst);
                if let Some(ref sf) = stop_file {
                    if Path::new(sf).exists() {
                        sv.store(0, Ordering::SeqCst);
                        if let Ok(mut g) = srs.lock() {
                            *g = Some("COOPERATIVE_STOP_SIGNAL_RECEIVED".to_string());
                        }
                        sr.store(true, Ordering::SeqCst);
                        break;
                    }
                }
                if let Some(ref ff) = feed_file {
                    match fs::read_to_string(ff) {
                        Ok(raw) => match serde_json::from_str::<Value>(raw.trim()) {
                            Ok(sample) => {
                                let (k3, rsn) = check_thermal_sample(Some(&sample), &t_cfg);
                                if k3 != 1 {
                                    sv.store(k3, Ordering::SeqCst);
                                    if let Ok(mut g) = srs.lock() {
                                        *g = Some(format!("RUNTIME_THERMAL_FEED_BLOCKED: {}", rsn));
                                    }
                                    sr.store(true, Ordering::SeqCst);
                                    break;
                                }
                            }
                            Err(_) => {
                                sv.store(0, Ordering::SeqCst);
                                if let Ok(mut g) = srs.lock() {
                                    *g = Some("RUNTIME_THERMAL_FEED_UNPARSEABLE".to_string());
                                }
                                sr.store(true, Ordering::SeqCst);
                                break;
                            }
                        },
                        Err(_) => {
                            sv.store(0, Ordering::SeqCst);
                            if let Ok(mut g) = srs.lock() {
                                *g = Some("RUNTIME_THERMAL_FEED_UNREADABLE".to_string());
                            }
                            sr.store(true, Ordering::SeqCst);
                            break;
                        }
                    }
                } else if let Some(ref init_sample) = initial_reading {
                    let (k3, rsn) = check_thermal_sample(Some(init_sample), &t_cfg);
                    if k3 != 1 {
                        sv.store(k3, Ordering::SeqCst);
                        if let Ok(mut g) = srs.lock() {
                            *g = Some(format!("RUNTIME_THERMAL_EXPIRED: {}", rsn));
                        }
                        sr.store(true, Ordering::SeqCst);
                        break;
                    }
                }
                if md.load(Ordering::SeqCst) {
                    break;
                }
                thread::sleep(Duration::from_millis(poll_ms));
            }
        })
    };

    // Give the supervisor thread at least one poll before entering guest code
    while supervisor_polls.load(Ordering::SeqCst) == 0 {
        thread::sleep(Duration::from_millis(1));
    }

    // Install active context for Cranelift hostcall
    let shared_addr_copy = ipc.addr.clone();
    ACTIVE_MEM_CTX.with(|cell| {
        *cell.borrow_mut() = Some(ActiveMemCtx {
            ipc,
            grant,
            owner_epoch,
            ops_executed: 0,
            last_refusal: None,
            stop_requested: Arc::clone(&stop_requested),
            stop_verdict: Arc::clone(&stop_verdict),
        });
    });

    let hostcall_addr = galerina_cap_mem_hostcall as *const () as usize as i64;
    let mut results: Vec<Value> = Vec::new();
    let mut overall_k3: i8 = K3_ALLOW;
    let mut overall_error: Option<String> = None;
    let mut stopped_during_execution = false;

    for (fuel, args) in &parsed_vectors {
        if stop_requested.load(Ordering::SeqCst) {
            stopped_during_execution = true;
            let sv = stop_verdict.load(Ordering::SeqCst);
            overall_k3 = if sv == 0 { K3_UNKNOWN } else { K3_DENY };
            overall_error = stop_reason.lock().ok().and_then(|g| g.clone())
                .or_else(|| Some("RUNTIME_THERMAL_COOPERATIVE_STOP".to_string()));
            break;
        }
        match run_native_code_wx_with_hostcall(&compiled.code, *fuel, args, hostcall_addr) {
            Ok(exec_res) => {
                if stop_requested.load(Ordering::SeqCst) {
                    stopped_during_execution = true;
                    let sv = stop_verdict.load(Ordering::SeqCst);
                    overall_k3 = if sv == 0 { K3_UNKNOWN } else { K3_DENY };
                    overall_error = stop_reason.lock().ok().and_then(|g| g.clone())
                        .or_else(|| Some("RUNTIME_THERMAL_COOPERATIVE_STOP".to_string()));
                    break;
                }
                if exec_res.k3_verdict != K3_ALLOW as i32 {
                    overall_k3 = if exec_res.k3_verdict == K3_UNKNOWN as i32 { K3_UNKNOWN } else { K3_DENY };
                    overall_error = Some(format!("NATIVE_FLOW_NON_ALLOW_K3_{}", exec_res.k3_verdict));
                    results.push(json!({ "args": args, "k3_verdict": exec_res.k3_verdict, "value": null }));
                    break;
                }
                results.push(json!({ "args": args, "k3_verdict": exec_res.k3_verdict, "value": exec_res.value }));
            }
            Err(e) => {
                overall_k3 = K3_DENY;
                overall_error = Some(e);
                break;
            }
        }
    }

    // Stop and join runtime thermal monitor thread
    monitor_done.store(true, Ordering::SeqCst);
    let _ = mon_handle.join();
    let total_polls = supervisor_polls.load(Ordering::SeqCst);

    // Slice 105: Honor ANY supervisor stop detected up through monitor thread join (even after the last vector!)
    if stop_requested.load(Ordering::SeqCst) {
        stopped_during_execution = true;
        let sv = stop_verdict.load(Ordering::SeqCst);
        overall_k3 = if sv == 0 { K3_UNKNOWN } else { K3_DENY };
        overall_error = stop_reason
            .lock()
            .ok()
            .and_then(|g| g.clone())
            .or_else(|| Some("RUNTIME_THERMAL_COOPERATIVE_STOP".to_string()));
    }

    // Post-execution passive thermal check: when --thermal-feed-file is configured, NEVER fall back
    // to the initial thermal_reading if the feed file is missing, unreadable, or unparseable!
    if overall_k3 == K3_ALLOW {
        if let Some(ref ff) = sup_opts.thermal_feed_file {
            match fs::read_to_string(ff) {
                Ok(raw) => match serde_json::from_str::<Value>(raw.trim()) {
                    Ok(sample) => {
                        let (post_k3, post_reason) = check_thermal_sample(Some(&sample), thermal_config);
                        if post_k3 != 1 {
                            overall_k3 = if post_k3 == 0 { K3_UNKNOWN } else { K3_DENY };
                            overall_error = Some(format!("THERMAL_POSTCHECK_BLOCKED: {}", post_reason));
                        }
                    }
                    Err(_) => {
                        overall_k3 = K3_UNKNOWN;
                        overall_error = Some("THERMAL_POSTCHECK_FEED_UNPARSEABLE".to_string());
                    }
                },
                Err(_) => {
                    overall_k3 = K3_UNKNOWN;
                    overall_error = Some("THERMAL_POSTCHECK_FEED_UNREADABLE".to_string());
                }
            }
        } else {
            let (post_k3, post_reason) = check_thermal_sample(thermal_reading, thermal_config);
            if post_k3 != 1 {
                overall_k3 = if post_k3 == 0 { K3_UNKNOWN } else { K3_DENY };
                overall_error = Some(format!("THERMAL_POSTCHECK_BLOCKED: {}", post_reason));
            }
        }
    }

    // UNCONDITIONAL M05 ERASURE ON EVERY EXIT via the SINGLE shared Rust MemoryOwner!
    let ctx = ACTIVE_MEM_CTX.with(|cell| cell.borrow_mut().take());
    let (ops_executed, last_refusal, erase_verified, erased_bytes, live_slots) = match ctx {
        Some(mut c) => {
            let end_resp = c.ipc.send_authenticated_cmd(&format!("END_SESSION\t{}", session_nonce)).ok();
            let stats_resp = c.ipc.send_authenticated_cmd("STATS").ok();
            let ev = end_resp.as_ref().and_then(|v| v.get("erase_verified")).and_then(|v| v.as_bool()).unwrap_or(false);
            let eb = end_resp.as_ref().and_then(|v| v.get("erased_bytes")).and_then(|v| v.as_u64()).unwrap_or(0);
            let ls = stats_resp.as_ref().and_then(|v| v.get("live_slots")).and_then(|v| v.as_u64()).unwrap_or(1);
            (c.ops_executed, c.last_refusal, ev, eb, ls)
        }
        None => (0, None, false, 0, 1),
    };

    if !erase_verified || live_slots != 0 {
        overall_k3 = K3_DENY;
        overall_error = Some("M05_ERASE_NOT_VERIFIED".to_string());
    }
    let last_mem_reason = last_refusal.as_ref().map(|(_, r)| r.clone());
    if let Some((rk3, ref rreason)) = last_refusal {
        if overall_k3 == K3_ALLOW {
            overall_k3 = rk3;
        }
        if overall_error.is_none() || overall_error.as_deref().unwrap_or("").starts_with("NATIVE_FLOW_NON_ALLOW") {
            overall_error = Some(rreason.clone());
        }
    }
    if stopped_during_execution {
        results.clear();
    }

    emit_json(&json!({
        "phase": "SESSION_COMPLETE",
        "ok": overall_k3 == K3_ALLOW && erase_verified && live_slots == 0,
        "k3_verdict": overall_k3,
        "error": overall_error,
        "code_sha256": compiled.code_sha256,
        "session_nonce": session_nonce,
        "shared_owner_ipc": true,
        "shared_owner_addr": shared_addr_copy,
        "ops_executed": ops_executed,
        "last_mem_reason": last_mem_reason,
        "erase_verified": erase_verified,
        "erased_bytes": erased_bytes,
        "live_slots": live_slots,
        "rust_self_supervised": true,
        "supervisor_polls": total_polls,
        "cooperative_stop_used": stopped_during_execution,
        "stopped_during_execution": stopped_during_execution,
        "results": if overall_k3 == K3_ALLOW { results } else { vec![] },
    }));
    if overall_k3 == K3_ALLOW { 0 } else { 1 }
}
