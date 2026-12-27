// Slice 103: Checked Cranelift Native x86-64 -> Rust MemoryOwner Hostcall Interface.
// Zero writable raw pointers are ever passed to native guest code.
// Honest architecture boundary: this native worker instantiates the galerina_memory_owner::MemoryOwner
// crate directly inside the isolated W^X native process (separate OS process from the Node host's
// galerina-memory-owner.exe used by wasm-hybrid and slide-vok-bridge; cross-process daemon unification
// is planned for a subsequent slice).
// Enforces:
//   - Mandatory pre- and post-execution Ed25519 passive thermal supervision (same as compile_and_run);
//   - Out-of-band trusted Ed25519 authority pubkey (CLI/env only, never stdin);
//   - OS-CSPRNG session_nonce bound with exact compiled Cranelift code_sha256;
//   - Strict fuel & i32 vector argument validation (no silent coercion or truncation);
//   - Secret taint enforcement (cap_read_i32 results are secret-tainted: no raw return or secret branch);
//   - Unconditional owner.end_session() M05 erasure on every exit.

use crate::codegen::{compile_flow_cranelift, CRANELIFT_VERSION};
use crate::ir::{parse_module, validate_module, MAX_FUEL};
use crate::thermal::{verify_passive_thermal_reading, TrustedThermalConfig};
use crate::trampoline::{
    run_native_code_wx_with_hostcall, K3_TAG_ALLOW, K3_TAG_DENY, K3_TAG_UNKNOWN,
};
use galerina_memory_owner::{
    MemoryOwner, SignedGrant, SignedRevocationSnapshot, K3_ALLOW, K3_DENY, K3_UNKNOWN,
};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::io::{self, BufRead, Write};

const OP_ALLOC_SECRET: i64 = 1;
const OP_WRITE_I32: i64 = 2;
const OP_READ_I32: i64 = 3;
const OP_FREE_ERASE: i64 = 4;

struct ActiveMemCtx {
    owner: MemoryOwner,
    grant: SignedGrant,
    hostcall_count: u64,
    denied_count: u64,
    last_reason: &'static str,
}

thread_local! {
    static ACTIVE_MEM_CTX: RefCell<Option<ActiveMemCtx>> = RefCell::new(None);
}

#[inline]
fn pack_hostcall_k3(k3: i8, value: i32) -> i64 {
    let tag: u64 = match k3 {
        K3_ALLOW => K3_TAG_ALLOW,
        K3_UNKNOWN => K3_TAG_UNKNOWN,
        _ => K3_TAG_DENY,
    };
    let val_bits = if k3 == K3_ALLOW {
        (value as u32) as u64
    } else {
        0u64
    };
    ((tag << 32) | val_bits) as i64
}

/// Checked extern "C" hostcall invoked directly from Cranelift-compiled x86-64 code.
pub extern "C" fn galerina_cap_mem_hostcall(op: i64, a0: i64, a1: i64, a2: i64) -> i64 {
    ACTIVE_MEM_CTX.with(|cell| {
        let mut borrow = cell.borrow_mut();
        let Some(ctx) = borrow.as_mut() else {
            return pack_hostcall_k3(K3_DENY, 0);
        };
        ctx.hostcall_count = ctx.hostcall_count.saturating_add(1);
        let epoch = ctx.owner.stats().owner_epoch;
        match op {
            OP_ALLOC_SECRET => {
                if a0 <= 0 || a0 > (i32::MAX as i64) {
                    ctx.denied_count += 1;
                    ctx.last_reason = "ALLOC_SIZE_INVALID";
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let out = ctx.owner.alloc(a0 as usize, &ctx.grant);
                ctx.last_reason = out.reason;
                if out.k3 != K3_ALLOW {
                    ctx.denied_count += 1;
                    return pack_hostcall_k3(out.k3, 0);
                }
                match out.handle_id {
                    Some(hid) if hid <= (i32::MAX as u64) => pack_hostcall_k3(K3_ALLOW, hid as i32),
                    _ => {
                        ctx.denied_count += 1;
                        ctx.last_reason = "HANDLE_ID_OVERFLOW_I32";
                        pack_hostcall_k3(K3_DENY, 0)
                    }
                }
            }
            OP_WRITE_I32 => {
                if a0 <= 0 || a1 < 0 {
                    ctx.denied_count += 1;
                    ctx.last_reason = "WRITE_ARGS_INVALID";
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let bytes = (a2 as i32).to_le_bytes();
                let out = ctx.owner.write(a0 as u64, epoch, a1 as usize, &bytes, &ctx.grant);
                ctx.last_reason = out.reason;
                if out.k3 != K3_ALLOW {
                    ctx.denied_count += 1;
                    return pack_hostcall_k3(out.k3, 0);
                }
                pack_hostcall_k3(K3_ALLOW, out.written_bytes as i32)
            }
            OP_READ_I32 => {
                if a0 <= 0 || a1 < 0 {
                    ctx.denied_count += 1;
                    ctx.last_reason = "READ_ARGS_INVALID";
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let out = ctx.owner.read(a0 as u64, epoch, a1 as usize, 4, &ctx.grant);
                ctx.last_reason = out.reason;
                if out.k3 != K3_ALLOW || out.data.len() != 4 {
                    ctx.denied_count += 1;
                    return pack_hostcall_k3(
                        if out.k3 == K3_UNKNOWN { K3_UNKNOWN } else { K3_DENY },
                        0,
                    );
                }
                let val = i32::from_le_bytes([out.data[0], out.data[1], out.data[2], out.data[3]]);
                pack_hostcall_k3(K3_ALLOW, val)
            }
            OP_FREE_ERASE => {
                if a0 <= 0 {
                    ctx.denied_count += 1;
                    ctx.last_reason = "FREE_HANDLE_INVALID";
                    return pack_hostcall_k3(K3_DENY, 0);
                }
                let out = ctx.owner.free(a0 as u64, epoch, &ctx.grant);
                ctx.last_reason = out.reason;
                if out.k3 != K3_ALLOW || !out.erase_verified {
                    ctx.denied_count += 1;
                    return pack_hostcall_k3(
                        if out.k3 == K3_UNKNOWN { K3_UNKNOWN } else { K3_DENY },
                        0,
                    );
                }
                pack_hostcall_k3(K3_ALLOW, 1)
            }
            _ => {
                ctx.denied_count += 1;
                ctx.last_reason = "UNKNOWN_CAP_MEM_OP";
                pack_hostcall_k3(K3_DENY, 0)
            }
        }
    })
}

fn parse_u64_field(v: &Value, key: &str) -> Result<u64, String> {
    match v.get(key) {
        Some(Value::Number(n)) => n.as_u64().ok_or_else(|| format!("invalid u64 field {}", key)),
        Some(Value::String(s)) => s.parse::<u64>().map_err(|_| format!("invalid u64 string {}", key)),
        _ => Err(format!("missing u64 field {}", key)),
    }
}

fn parse_str_field(v: &Value, key: &str) -> Result<String, String> {
    v.get(key)
        .and_then(|x| x.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| format!("missing string field {}", key))
}

fn parse_signed_revocation(v: &Value) -> Result<SignedRevocationSnapshot, String> {
    let mut revoked_grant_ids = Vec::new();
    if let Some(arr) = v.get("revokedGrantIds").and_then(|x| x.as_array()) {
        for item in arr {
            let gid = match item {
                Value::Number(n) => n.as_u64().ok_or_else(|| "bad revokedGrantId".to_string())?,
                Value::String(s) => s.parse::<u64>().map_err(|_| "bad revokedGrantId str".to_string())?,
                _ => return Err("bad revokedGrantId type".to_string()),
            };
            revoked_grant_ids.push(gid);
        }
    }
    Ok(SignedRevocationSnapshot {
        session_nonce: parse_str_field(v, "sessionNonce")?,
        revocation_seq: parse_u64_field(v, "revocationSeq")?,
        revocation_epoch: parse_u64_field(v, "revocationEpoch")?,
        program_digest: parse_str_field(v, "programDigest")?,
        issued_at_ms: parse_u64_field(v, "issuedAtMs")?,
        expires_at_ms: parse_u64_field(v, "expiresAtMs")?,
        revoked_grant_ids,
        signature_hex: parse_str_field(v, "signatureHex")?,
        evidence: v.get("evidence").and_then(|x| x.as_bool()).unwrap_or(false),
    })
}

fn parse_signed_grant(v: &Value) -> Result<SignedGrant, String> {
    let effect_auth = v
        .get("effectAuth")
        .and_then(|x| x.as_i64())
        .ok_or_else(|| "missing effectAuth".to_string())? as i8;
    let self_key = v.get("pubkeyHex").is_some();
    Ok(SignedGrant {
        session_nonce: parse_str_field(v, "sessionNonce")?,
        grant_id: parse_u64_field(v, "grantId")?,
        caller_id: parse_u64_field(v, "callerId")?,
        perm_mask: parse_u64_field(v, "permMask")? as u8,
        grant_epoch: parse_u64_field(v, "grantEpoch")?,
        program_digest: parse_str_field(v, "programDigest")?,
        issued_at_ms: parse_u64_field(v, "issuedAtMs")?,
        expires_at_ms: parse_u64_field(v, "expiresAtMs")?,
        effect_auth,
        signature_hex: parse_str_field(v, "signatureHex")?,
        self_pubkey_present: self_key,
        evidence: v.get("evidence").and_then(|x| x.as_bool()).unwrap_or(false),
    })
}

fn parse_strict_vectors(arr: &[Value]) -> Result<Vec<(i64, Vec<i32>)>, String> {
    let mut out = Vec::with_capacity(arr.len());
    for (idx, v) in arr.iter().enumerate() {
        let fuel = v
            .get("fuel")
            .and_then(|x| x.as_i64())
            .ok_or_else(|| format!("vector[{}] missing integer fuel", idx))?;
        if fuel < 0 || fuel > MAX_FUEL {
            return Err(format!("vector[{}] fuel out of range [0, {}]: {}", idx, MAX_FUEL, fuel));
        }
        let args_val = v
            .get("args")
            .and_then(|x| x.as_array())
            .ok_or_else(|| format!("vector[{}] missing args array", idx))?;
        if args_val.len() > 4 {
            return Err(format!("vector[{}] exceeds max 4 args: {}", idx, args_val.len()));
        }
        let mut args = Vec::with_capacity(args_val.len());
        for (aidx, a) in args_val.iter().enumerate() {
            let n = a
                .as_i64()
                .ok_or_else(|| format!("vector[{}].args[{}] is not an integer", idx, aidx))?;
            if n < (i32::MIN as i64) || n > (i32::MAX as i64) {
                return Err(format!("vector[{}].args[{}] out of i32 range: {}", idx, aidx, n));
            }
            args.push(n as i32);
        }
        out.push((fuel, args));
    }
    Ok(out)
}

pub fn run_cap_mem_session_cli(
    trusted_pubkey_hex: Option<String>,
    thermal_config: &TrustedThermalConfig,
) -> i32 {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    let mut lines = stdin.lock().lines();

    let line1 = match lines.next() {
        Some(Ok(l)) => l,
        _ => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"missing init request line"}));
            return 1;
        }
    };
    let req1: Value = match serde_json::from_str(&line1) {
        Ok(v) => v,
        Err(e) => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":format!("bad init json: {}", e)}));
            return 1;
        }
    };

    let flow_name = match req1.get("flow").and_then(|x| x.as_str()) {
        Some(s) => s,
        None => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"missing flow"}));
            return 1;
        }
    };
    let mod_val = match req1.get("module") {
        Some(v) => v,
        None => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"missing module"}));
            return 1;
        }
    };
    let parsed = match parse_module(mod_val) {
        Ok(m) => m,
        Err(e) => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":e.k3_verdict(),"error":e.message()}));
            return 1;
        }
    };
    let validated = match validate_module(&parsed) {
        Ok(v) => v,
        Err(e) => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":e.k3_verdict(),"error":e.message()}));
            return 1;
        }
    };
    let compiled = match compile_flow_cranelift(&parsed, &validated, flow_name, None, "speed") {
        Ok(c) => c,
        Err(e) => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":e}));
            return 1;
        }
    };

    let owner_epoch = req1.get("owner_epoch").and_then(|x| x.as_u64()).unwrap_or(1);
    let max_alloc_bytes = req1.get("max_alloc_bytes").and_then(|x| x.as_u64()).unwrap_or(4096) as usize;
    let max_slots = req1.get("max_slots").and_then(|x| x.as_u64()).unwrap_or(16) as usize;

    let mut owner = match MemoryOwner::with_config(
        owner_epoch,
        1,
        u64::MAX,
        max_alloc_bytes,
        max_slots,
        compiled.code_sha256.clone(),
        trusted_pubkey_hex.as_deref(),
    ) {
        Some(o) => o,
        None => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"memory owner config invalid"}));
            return 1;
        }
    };

    let begin = owner.begin_session();
    if begin.k3 != K3_ALLOW {
        let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":begin.k3,"error":begin.reason}));
        return 1;
    }
    let session_nonce = match begin.session_nonce {
        Some(n) => n,
        None => {
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"missing owner session_nonce"}));
            return 1;
        }
    };

    let _ = writeln!(
        stdout,
        "{}",
        json!({
            "ok": true,
            "status": "AWAITING_GRANT",
            "cranelift_version": CRANELIFT_VERSION,
            "code_sha256": compiled.code_sha256,
            "code_size_bytes": compiled.code.len(),
            "session_nonce": session_nonce,
        })
    );
    let _ = stdout.flush();

    let line2 = match lines.next() {
        Some(Ok(l)) => l,
        _ => {
            let cleanup = owner.end_session(&session_nonce);
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"missing grant line","erase_verified":cleanup.erase_verified,"erased_bytes":cleanup.erased_bytes,"live_slots":owner.stats().live_slots}));
            return 1;
        }
    };
    let req2: Value = match serde_json::from_str(&line2) {
        Ok(v) => v,
        Err(e) => {
            let cleanup = owner.end_session(&session_nonce);
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":format!("bad grant json: {}", e),"erase_verified":cleanup.erase_verified,"erased_bytes":cleanup.erased_bytes,"live_slots":owner.stats().live_slots}));
            return 1;
        }
    };

    // Mandatory pre-execution passive thermal supervision (same Ed25519 sensor check as compile_and_run!)
    let thermal_val = req2.get("thermal_reading");
    if let Err(e) = verify_passive_thermal_reading(thermal_val, true, thermal_config) {
        let cleanup = owner.end_session(&session_nonce);
        let _ = writeln!(
            stdout,
            "{}",
            json!({
                "ok": false,
                "k3_verdict": e.k3_verdict(),
                "error": format!("thermal supervision refused execution: {}", e.message()),
                "thermal_supervised": true,
                "code_sha256": compiled.code_sha256,
                "session_nonce": session_nonce,
                "hostcall_count": 0,
                "denied_count": 0,
                "erased_bytes": cleanup.erased_bytes,
                "erase_verified": cleanup.erase_verified,
                "live_slots": owner.stats().live_slots,
            })
        );
        return 1;
    }

    let rev = match req2.get("signed_revocation").ok_or_else(|| "missing signed_revocation".to_string()).and_then(parse_signed_revocation) {
        Ok(r) => r,
        Err(e) => {
            let cleanup = owner.end_session(&session_nonce);
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":e,"erase_verified":cleanup.erase_verified,"erased_bytes":cleanup.erased_bytes,"live_slots":owner.stats().live_slots}));
            return 1;
        }
    };
    let grant = match req2.get("signed_grant").ok_or_else(|| "missing signed_grant".to_string()).and_then(parse_signed_grant) {
        Ok(g) => g,
        Err(e) => {
            let cleanup = owner.end_session(&session_nonce);
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":e,"erase_verified":cleanup.erase_verified,"erased_bytes":cleanup.erased_bytes,"live_slots":owner.stats().live_slots}));
            return 1;
        }
    };
    let raw_vectors = match req2.get("vectors").and_then(|x| x.as_array()) {
        Some(arr) if !arr.is_empty() => arr,
        _ => {
            let cleanup = owner.end_session(&session_nonce);
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":"missing vectors","erase_verified":cleanup.erase_verified,"erased_bytes":cleanup.erased_bytes,"live_slots":owner.stats().live_slots}));
            return 1;
        }
    };
    let parsed_vectors = match parse_strict_vectors(raw_vectors) {
        Ok(v) => v,
        Err(e) => {
            let cleanup = owner.end_session(&session_nonce);
            let _ = writeln!(stdout, "{}", json!({"ok":false,"k3_verdict":-1,"error":e,"erase_verified":cleanup.erase_verified,"erased_bytes":cleanup.erased_bytes,"live_slots":owner.stats().live_slots}));
            return 1;
        }
    };

    let rev_out = owner.sync_revocation(&rev);
    if rev_out.k3 != K3_ALLOW {
        let cleanup = owner.end_session(&session_nonce);
        let _ = writeln!(
            stdout,
            "{}",
            json!({
                "ok": false,
                "k3_verdict": rev_out.k3,
                "error": rev_out.reason,
                "thermal_supervised": true,
                "code_sha256": compiled.code_sha256,
                "session_nonce": session_nonce,
                "hostcall_count": 0,
                "denied_count": 0,
                "erased_bytes": cleanup.erased_bytes,
                "erase_verified": cleanup.erase_verified,
                "live_slots": owner.stats().live_slots,
            })
        );
        return 1;
    }

    ACTIVE_MEM_CTX.with(|cell| {
        *cell.borrow_mut() = Some(ActiveMemCtx {
            owner,
            grant,
            hostcall_count: 0,
            denied_count: 0,
            last_reason: "OK",
        });
    });

    let hostcall_addr = galerina_cap_mem_hostcall as *const () as usize as i64;
    let mut results = Vec::with_capacity(parsed_vectors.len());
    let mut overall_k3: i8 = K3_ALLOW;
    let mut exec_error: Option<String> = None;

    for (fuel, args) in &parsed_vectors {
        match run_native_code_wx_with_hostcall(&compiled.code, *fuel, args, hostcall_addr) {
            Ok(r) => {
                if r.k3_verdict == (K3_DENY as i32) {
                    overall_k3 = K3_DENY;
                } else if r.k3_verdict == (K3_UNKNOWN as i32) && overall_k3 == K3_ALLOW {
                    overall_k3 = K3_UNKNOWN;
                }
                results.push(r.to_json());
            }
            Err(e) => {
                overall_k3 = K3_DENY;
                exec_error = Some(e);
                break;
            }
        }
    }

    let (mut owner_after, hostcall_count, denied_count, last_reason) = ACTIVE_MEM_CTX.with(|cell| {
        let ctx = cell.borrow_mut().take().expect("active mem ctx missing");
        (ctx.owner, ctx.hostcall_count, ctx.denied_count, ctx.last_reason)
    });
    let cleanup = owner_after.end_session(&session_nonce);
    let live_slots = owner_after.stats().live_slots;

    if !cleanup.erase_verified || cleanup.k3 != K3_ALLOW || live_slots != 0 {
        overall_k3 = K3_DENY;
    }

    // Post-execution passive thermal check (withhold results on post-exec thermal fault!)
    if let Err(e) = verify_passive_thermal_reading(thermal_val, true, thermal_config) {
        let _ = writeln!(
            stdout,
            "{}",
            json!({
                "ok": false,
                "k3_verdict": e.k3_verdict(),
                "error": format!("post-execution thermal stop (results withheld): {}", e.message()),
                "thermal_supervised": true,
                "code_sha256": compiled.code_sha256,
                "session_nonce": session_nonce,
                "results": [],
                "hostcall_count": hostcall_count,
                "denied_count": denied_count,
                "last_mem_reason": last_reason,
                "erased_bytes": cleanup.erased_bytes,
                "erase_verified": cleanup.erase_verified,
                "live_slots": live_slots,
            })
        );
        return 1;
    }

    let ok = overall_k3 == K3_ALLOW && exec_error.is_none();
    let _ = writeln!(
        stdout,
        "{}",
        json!({
            "ok": ok,
            "k3_verdict": overall_k3,
            "error": exec_error,
            "thermal_supervised": true,
            "owner_isolation_mode": "process_local_memory_owner_crate",
            "code_sha256": compiled.code_sha256,
            "session_nonce": session_nonce,
            "results": results,
            "hostcall_count": hostcall_count,
            "denied_count": denied_count,
            "last_mem_reason": last_reason,
            "erased_bytes": cleanup.erased_bytes,
            "erase_verified": cleanup.erase_verified,
            "live_slots": live_slots,
        })
    );
    let _ = stdout.flush();
    if ok { 0 } else { 1 }
}
