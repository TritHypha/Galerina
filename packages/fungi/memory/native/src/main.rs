#![forbid(unsafe_code)]

//! Persistent single-owner stdin/stdout line-protocol runner for galerina-memory-owner (Slice 101).
//! Out-of-band trust anchor ONLY (NEVER accepted over stdin from the untrusted caller):
//!   --trusted-authority-pubkey-hex <64-hex> OR env GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX
//!
//! Commands:
//!   INIT	<epoch>	<initial_handle_id>	<max_handle_id>	<max_alloc_bytes>	<max_slots>	<program_digest>
//!   BEGIN_SESSION   (owner generates 128-bit OS-CSPRNG session_nonce; caller-supplied nonce refused)
//!   END_SESSION	<session_nonce_32hex>
//!   REVOKE_SYNC	<session_nonce>	<seq>	<epoch>	<program_digest>	<issued_ms>	<expires_ms>	<revoked_ids_csv>	<sig_hex>	<evidence>
//!   ALLOC	<bytes>	<grant_fields(12)>
//!   WRITE	<handle_id>	<handle_epoch>	<offset>	<hex_bytes>	<grant_fields(12)>
//!   READ	<handle_id>	<handle_epoch>	<offset>	<req_len>	<grant_fields(12)>
//!   FREE	<handle_id>	<handle_epoch>	<grant_fields(12)>
//!   STATS
//!   CLOSE_SESSION
//!   SHUTDOWN
//!
//! grant_fields(12):
//!   session_nonce, grant_id, caller_id, perm_mask, grant_epoch, program_digest,
//!   issued_at_ms, expires_at_ms, effect_auth, signature_hex, self_pubkey_present(0|1), evidence(0|1)

use galerina_memory_owner::{
    compute_ipc_auth_mac, constant_time_eq_str, generate_os_ipc_token, generate_os_session_nonce, ipc_aead::IpcAeadChannel, is_valid_session_nonce, scrub_bytes, K3_ALLOW,
    MemoryOwner, OwnerOutcome, SignedGrant, SignedRevocationSnapshot, K3_DENY, K3_UNKNOWN,
};
use std::env;
use std::io::{self, BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

const MAX_LINE_BYTES: usize = 262_144;
const MAX_COMMANDS: usize = 16_384;

fn parse_bool01(s: &str) -> Option<bool> {
    match s {
        "0" => Some(false),
        "1" => Some(true),
        _ => None,
    }
}

fn parse_signed_grant(fields: &[&str]) -> Option<SignedGrant> {
    if fields.len() != 12 {
        return None;
    }
    Some(SignedGrant {
        session_nonce: fields[0].to_string(),
        grant_id: fields[1].parse().ok()?,
        caller_id: fields[2].parse().ok()?,
        perm_mask: fields[3].parse().ok()?,
        grant_epoch: fields[4].parse().ok()?,
        program_digest: fields[5].to_string(),
        issued_at_ms: fields[6].parse().ok()?,
        expires_at_ms: fields[7].parse().ok()?,
        effect_auth: fields[8].parse().ok()?,
        signature_hex: fields[9].to_string(),
        self_pubkey_present: parse_bool01(fields[10])?,
        evidence: parse_bool01(fields[11])?,
    })
}

fn parse_revocation_ids(csv: &str) -> Option<Vec<u64>> {
    if csv.is_empty() || csv == "-" {
        return Some(Vec::new());
    }
    let mut out = Vec::new();
    for part in csv.split(',') {
        out.push(part.parse::<u64>().ok()?);
    }
    Some(out)
}

fn decode_hex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    let mut i = 0;
    while i < bytes.len() {
        let hi = hex_nibble(bytes[i])?;
        let lo = hex_nibble(bytes[i + 1])?;
        out.push((hi << 4) | lo);
        i += 2;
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

fn encode_hex(data: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(data.len() * 2);
    for &b in data {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn format_outcome(o: &OwnerOutcome) -> String {
    let sn = match &o.session_nonce {
        Some(v) => format!("\"{}\"", v),
        None => "null".to_string(),
    };
    let hid = match o.handle_id {
        Some(v) => format!("\"{}\"", v),
        None => "null".to_string(),
    };
    let hep = match o.handle_epoch {
        Some(v) => format!("\"{}\"", v),
        None => "null".to_string(),
    };
    format!(
        "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":{},\"reason\":\"{}\",\"session_nonce\":{},\"handle_id\":{},\"handle_epoch\":{},\"data_hex\":\"{}\",\"written_bytes\":{},\"erased_bytes\":{},\"erase_verified\":{},\"handle_table_private\":true,\"single_owner_enforced\":true}}",
        o.k3,
        o.reason,
        sn,
        hid,
        hep,
        encode_hex(&o.data),
        o.written_bytes,
        o.erased_bytes,
        o.erase_verified
    )
}

fn format_err(k3: i8, reason: &str) -> String {
    format!(
        "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":{},\"reason\":\"{}\",\"session_nonce\":null,\"handle_id\":null,\"handle_epoch\":null,\"data_hex\":\"\",\"written_bytes\":0,\"erased_bytes\":0,\"erase_verified\":false,\"handle_table_private\":true,\"single_owner_enforced\":true}}",
        k3, reason
    )
}

fn format_stats(reason: &str, m: &MemoryOwner) -> String {
    let st = m.stats();
    format!(
        "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":1,\"reason\":\"{}\",\"owner_epoch\":\"{}\",\"live_slots\":{},\"max_slots\":{},\"max_alloc_bytes\":{},\"exhausted\":{},\"trusted_key_configured\":{},\"revocation_seq\":{},\"revoked_count\":{},\"sessions_started\":{},\"total_ops_executed\":{},\"handle_table_private\":true,\"single_owner_enforced\":true}}",
        reason,
        st.owner_epoch,
        st.live_slots,
        st.max_slots,
        st.max_alloc_bytes,
        st.exhausted,
        st.trusted_key_configured,
        st.revocation_seq,
        st.revoked_count,
        st.sessions_started,
        st.total_ops_executed
    )
}

fn load_out_of_band_pubkey() -> Result<Option<String>, &'static str> {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut cli_key: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--ipc-listen" {
            i += 1;
            continue;
        }
        if args[i] == "--trusted-authority-pubkey-hex" {
            if i + 1 >= args.len() || cli_key.is_some() {
                return Err("TRUSTED_KEY_CLI_INVALID");
            }
            cli_key = Some(args[i + 1].clone());
            i += 2;
        } else {
            return Err("UNKNOWN_CLI_ARG");
        }
    }
    if let Some(k) = cli_key {
        return Ok(Some(k));
    }
    if let Ok(k) = env::var("GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX") {
        let trimmed = k.trim().to_string();
        if !trimmed.is_empty() {
            return Ok(Some(trimmed));
        }
    }
    Ok(None)
}

fn dispatch_command(
    parts: &[&str],
    owner: &mut Option<MemoryOwner>,
    trusted_pubkey: Option<&str>,
    allow_admin: bool,
    ipc_info: Option<(&str, &str)>,
    client_active_nonce: &mut Option<String>,
) -> (String, bool) {
    let mut should_exit = false;
    let response = match parts[0] {
        "INIT" => {
            if !allow_admin {
                format_err(K3_DENY, "IPC_ADMIN_COMMAND_FORBIDDEN")
            } else if parts.len() > 7 {
                format_err(K3_DENY, "INIT_PUBKEY_IN_STDIN_REFUSED")
            } else if parts.len() != 7 {
                format_err(K3_DENY, "INIT_BAD_ARITY")
            } else {
                let parsed = (|| -> Option<MemoryOwner> {
                    let epoch: u64 = parts[1].parse().ok()?;
                    let init_id: u64 = parts[2].parse().ok()?;
                    let max_id: u64 = parts[3].parse().ok()?;
                    let max_bytes: usize = parts[4].parse().ok()?;
                    let max_slots: usize = parts[5].parse().ok()?;
                    let prog = parts[6].to_string();
                    MemoryOwner::with_config(epoch, init_id, max_id, max_bytes, max_slots, prog, trusted_pubkey)
                })();
                match parsed {
                    Some(m) => {
                        let s = format_stats("INIT_OK", &m);
                        *owner = Some(m);
                        s
                    }
                    None => format_err(K3_DENY, "INIT_PARAMS_INVALID"),
                }
            }
        }
        "IPC_INFO" => {
            if !allow_admin {
                format_err(K3_DENY, "IPC_ADMIN_COMMAND_FORBIDDEN")
            } else {
                match ipc_info {
                    Some((addr, tok)) => format!(
                        r#"{{"schema":"galerina.secure-memory-handle.v1","k3":1,"reason":"IPC_INFO_OK","ipc_addr":"{}","ipc_token_hex":"{}"}}"#,
                        addr, tok
                    ),
                    None => format_err(K3_UNKNOWN, "IPC_NOT_ENABLED"),
                }
            }
        }
        "BEGIN_SESSION" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() > 1 {
                    format_err(K3_DENY, "CALLER_SUPPLIED_SESSION_NONCE_REFUSED")
                } else {
                    let o = m.begin_session();
                    if o.k3 == K3_ALLOW {
                        *client_active_nonce = o.session_nonce.clone();
                    }
                    format_outcome(&o)
                }
            }
        },
        "BEGIN_SESSION_FOR_PROGRAM" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 2 {
                    format_err(K3_DENY, "BEGIN_SESSION_FOR_PROGRAM_BAD_ARITY")
                } else {
                    let o = m.begin_session_for_program(Some(parts[1]));
                    if o.k3 == K3_ALLOW {
                        *client_active_nonce = o.session_nonce.clone();
                    }
                    format_outcome(&o)
                }
            }
        },
        "END_SESSION" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 2 {
                    format_err(K3_DENY, "END_SESSION_BAD_ARITY")
                } else {
                    let o = m.end_session(parts[1]);
                    if o.k3 == K3_ALLOW {
                        *client_active_nonce = None;
                    }
                    format_outcome(&o)
                }
            }
        },
        "REVOKE_SYNC" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 10 {
                    format_err(K3_DENY, "REVOKE_SYNC_BAD_ARITY")
                } else {
                    let parsed = (|| -> Option<SignedRevocationSnapshot> {
                        Some(SignedRevocationSnapshot {
                            session_nonce: parts[1].to_string(),
                            revocation_seq: parts[2].parse().ok()?,
                            revocation_epoch: parts[3].parse().ok()?,
                            program_digest: parts[4].to_string(),
                            issued_at_ms: parts[5].parse().ok()?,
                            expires_at_ms: parts[6].parse().ok()?,
                            revoked_grant_ids: parse_revocation_ids(parts[7])?,
                            signature_hex: parts[8].to_string(),
                            evidence: parse_bool01(parts[9])?,
                        })
                    })();
                    match parsed {
                        Some(snap) => format_outcome(&m.sync_revocation(&snap)),
                        None => format_err(K3_UNKNOWN, "REVOKE_SYNC_PARSE_ERROR"),
                    }
                }
            }
        },
        "ALLOC" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 14 {
                    format_err(K3_DENY, "ALLOC_BAD_ARITY")
                } else {
                    match (parts[1].parse::<usize>().ok(), parse_signed_grant(&parts[2..14])) {
                        (Some(bytes), Some(grant)) => format_outcome(&m.alloc(bytes, &grant)),
                        _ => format_err(K3_UNKNOWN, "ALLOC_PARSE_ERROR"),
                    }
                }
            }
        },
        "WRITE" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 17 {
                    format_err(K3_DENY, "WRITE_BAD_ARITY")
                } else {
                    match (
                        parts[1].parse::<u64>().ok(),
                        parts[2].parse::<u64>().ok(),
                        parts[3].parse::<usize>().ok(),
                        decode_hex(parts[4]),
                        parse_signed_grant(&parts[5..17]),
                    ) {
                        (Some(hid), Some(hep), Some(off), Some(data), Some(grant)) => {
                            format_outcome(&m.write(hid, hep, off, &data, &grant))
                        }
                        _ => format_err(K3_UNKNOWN, "WRITE_PARSE_ERROR"),
                    }
                }
            }
        },
        "READ" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 17 {
                    format_err(K3_DENY, "READ_BAD_ARITY")
                } else {
                    match (
                        parts[1].parse::<u64>().ok(),
                        parts[2].parse::<u64>().ok(),
                        parts[3].parse::<usize>().ok(),
                        parts[4].parse::<usize>().ok(),
                        parse_signed_grant(&parts[5..17]),
                    ) {
                        (Some(hid), Some(hep), Some(off), Some(len), Some(grant)) => {
                            format_outcome(&m.read(hid, hep, off, len, &grant))
                        }
                        _ => format_err(K3_UNKNOWN, "READ_PARSE_ERROR"),
                    }
                }
            }
        },
        "FREE" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                if parts.len() != 15 {
                    format_err(K3_DENY, "FREE_BAD_ARITY")
                } else {
                    match (
                        parts[1].parse::<u64>().ok(),
                        parts[2].parse::<u64>().ok(),
                        parse_signed_grant(&parts[3..15]),
                    ) {
                        (Some(hid), Some(hep), Some(grant)) => format_outcome(&m.free(hid, hep, &grant)),
                        _ => format_err(K3_UNKNOWN, "FREE_PARSE_ERROR"),
                    }
                }
            }
        },
        "CLOSE_SESSION" => match owner.as_mut() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => {
                *client_active_nonce = None;
                format_outcome(&m.close_and_scrub_all())
            }
        },
        "SHUTDOWN" => {
            if !allow_admin {
                format_err(K3_DENY, "IPC_ADMIN_COMMAND_FORBIDDEN")
            } else {
                should_exit = true;
                *client_active_nonce = None;
                match owner.as_mut() {
                    None => format_err(K3_DENY, "SHUTDOWN_NO_OWNER"),
                    Some(m) => format_outcome(&m.close_and_scrub_all()),
                }
            }
        }
        "STATS" => match owner.as_ref() {
            None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
            Some(m) => format_stats("STATS_OK", m),
        },
        _ => format_err(K3_DENY, "UNKNOWN_COMMAND"),
    };
    (response, should_exit)
}

fn handle_ipc_client(
    stream: TcpStream,
    shared_owner: Arc<Mutex<Option<MemoryOwner>>>,
    expected_token: &str,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let mut writer = match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    };
    let mut reader = BufReader::new(stream);
    // Step 1: Client sends AUTH_INIT\t<client_nonce_32hex> (never sends ipc_token in plaintext)
    let mut first_line = String::new();
    if reader.read_line(&mut first_line).unwrap_or(0) == 0 || first_line.len() > MAX_LINE_BYTES {
        return;
    }
    let init_parts: Vec<&str> = first_line.trim().split('\t').collect();
    if init_parts.len() != 2 || init_parts[0] != "AUTH_INIT" || !is_valid_session_nonce(init_parts[1]) {
        let _ = writeln!(writer, "{}", format_err(K3_DENY, "IPC_AUTH_INIT_INVALID"));
        let _ = writer.flush();
        return;
    }
    let client_nonce = init_parts[1];
    let server_nonce = match generate_os_session_nonce() {
        Ok(n) => n,
        Err(reason) => {
            let _ = writeln!(writer, "{}", format_err(K3_UNKNOWN, reason));
            let _ = writer.flush();
            return;
        }
    };
    // Step 2: Server proves its identity to client first via server MAC (prevents impostor listeners)
    let server_mac = compute_ipc_auth_mac("server", expected_token, client_nonce, &server_nonce);
    let _ = writeln!(
        writer,
        r#"{{"schema":"galerina.secure-memory-handle.v1","k3":1,"reason":"IPC_CHALLENGE","server_nonce":"{}","server_mac":"{}"}}"#,
        server_nonce, server_mac
    );
    let _ = writer.flush();

    // Step 3: Client proves its identity via client MAC bound to both nonces
    let mut proof_line = String::new();
    if reader.read_line(&mut proof_line).unwrap_or(0) == 0 || proof_line.len() > MAX_LINE_BYTES {
        return;
    }
    let proof_parts: Vec<&str> = proof_line.trim().split('\t').collect();
    let expected_client_mac = compute_ipc_auth_mac("client", expected_token, client_nonce, &server_nonce);
    if proof_parts.len() != 2 || proof_parts[0] != "AUTH_PROOF" || !constant_time_eq_str(proof_parts[1], &expected_client_mac) {
        let _ = writeln!(writer, "{}", format_err(K3_DENY, "IPC_AUTH_FAILED"));
        let _ = writer.flush();
        return;
    }
    let _ = writeln!(
        writer,
        r#"{{"schema":"galerina.secure-memory-handle.v1","k3":1,"reason":"IPC_AUTH_OK"}}"#
    );
    let _ = writer.flush();

    // Slice 106: RFC 8439 ChaCha20-Poly1305 AEAD channel (separate directional keys, zero plaintext fallback!)
    let mut aead = IpcAeadChannel::derive(expected_token, client_nonce, &server_nonce);

    let mut client_active_nonce: Option<String> = None;
    let mut line = String::new();
    let mut count: usize = 0;
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                count += 1;
                if count > MAX_COMMANDS {
                    if let Ok(err_frame) = aead.seal_frame("s2c", &format_err(K3_DENY, "COMMAND_LIMIT_EXCEEDED")) {
                        let _ = writeln!(writer, "{}", err_frame);
                        let _ = writer.flush();
                    }
                    break;
                }
                if line.len() > MAX_LINE_BYTES {
                    if let Ok(err_frame) = aead.seal_frame("s2c", &format_err(K3_DENY, "LINE_TOO_LONG")) {
                        let _ = writeln!(writer, "{}", err_frame);
                        let _ = writer.flush();
                    }
                    break;
                }
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let mut payload = match aead.open_frame("c2s", trimmed) {
                    Ok(p) => p,
                    Err(reason) => {
                        if let Ok(err_frame) = aead.seal_frame("s2c", &format_err(K3_DENY, reason)) {
                            let _ = writeln!(writer, "{}", err_frame);
                            let _ = writer.flush();
                        }
                        break;
                    }
                };
                let parts: Vec<&str> = payload.split('\t').collect();
                let mut resp = {
                    let mut guard = match shared_owner.lock() {
                        Ok(g) => g,
                        Err(_) => {
                            let mut pb = std::mem::take(&mut payload).into_bytes();
                            scrub_bytes(&mut pb);
                            break;
                        }
                    };
                    dispatch_command(&parts, &mut guard, None, false, None, &mut client_active_nonce).0
                };
                let mut pb = std::mem::take(&mut payload).into_bytes();
                scrub_bytes(&mut pb);
                let sealed_resp = match aead.seal_frame("s2c", &resp) {
                    Ok(f) => f,
                    Err(_) => {
                        let mut rb = std::mem::take(&mut resp).into_bytes();
                        scrub_bytes(&mut rb);
                        break;
                    }
                };
                let mut rb = std::mem::take(&mut resp).into_bytes();
                scrub_bytes(&mut rb);
                if writeln!(writer, "{}", sealed_resp).is_err() || writer.flush().is_err() {
                    break;
                }
            }
        }
    }
    // Fail-closed disconnect cleanup: if an IPC client disconnects mid-session, erase all live slots!
    if let Some(nonce) = client_active_nonce.take() {
        if let Ok(mut guard) = shared_owner.lock() {
            if let Some(m) = guard.as_mut() {
                let _ = m.end_session(&nonce);
            }
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let ipc_enabled = args.iter().any(|a| a == "--ipc-listen");
    let out_of_band_pk = match load_out_of_band_pubkey() {
        Ok(pk) => pk,
        Err(reason) => {
            println!("{}", format_err(K3_DENY, reason));
            std::process::exit(1);
        }
    };
    let shared_owner: Arc<Mutex<Option<MemoryOwner>>> = Arc::new(Mutex::new(None));
    let shutdown_flag = Arc::new(AtomicBool::new(false));

    let mut ipc_addr_opt: Option<String> = None;
    let mut ipc_token_opt: Option<String> = None;
    let mut ipc_thread: Option<thread::JoinHandle<()>> = None;

    if ipc_enabled {
        let listener = match TcpListener::bind("127.0.0.1:0") {
            Ok(l) => l,
            Err(_) => {
                println!("{}", format_err(K3_DENY, "IPC_BIND_FAILED"));
                std::process::exit(1);
            }
        };
        let addr_str = match listener.local_addr() {
            Ok(a) => a.to_string(),
            Err(_) => std::process::exit(1),
        };
        let token = match generate_os_ipc_token() {
            Ok(t) => t,
            Err(_) => std::process::exit(1),
        };
        let _ = listener.set_nonblocking(true);
        ipc_addr_opt = Some(addr_str);
        ipc_token_opt = Some(token.clone());

        let owner_clone = Arc::clone(&shared_owner);
        let flag_clone = Arc::clone(&shutdown_flag);
        ipc_thread = Some(thread::spawn(move || {
            while !flag_clone.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((stream, _peer)) => {
                        let _ = stream.set_nonblocking(false);
                        handle_ipc_client(stream, Arc::clone(&owner_clone), &token);
                    }
                    Err(ref e) if e.kind() == io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(5));
                    }
                    Err(_) => break,
                }
            }
        }));
    }

    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());
    let mut stdin_active_nonce: Option<String> = None;
    let mut count: usize = 0;

    for line_res in stdin.lock().lines() {
        count += 1;
        if count > MAX_COMMANDS {
            let _ = writeln!(out, "{}", format_err(K3_DENY, "COMMAND_LIMIT_EXCEEDED"));
            let _ = out.flush();
            break;
        }
        let Ok(line) = line_res else {
            let _ = writeln!(out, "{}", format_err(K3_UNKNOWN, "STDIN_READ_ERROR"));
            let _ = out.flush();
            break;
        };
        if line.len() > MAX_LINE_BYTES {
            let _ = writeln!(out, "{}", format_err(K3_DENY, "LINE_TOO_LONG"));
            let _ = out.flush();
            break;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let parts: Vec<&str> = trimmed.split('\t').collect();
        let ipc_pair = match (&ipc_addr_opt, &ipc_token_opt) {
            (Some(a), Some(t)) => Some((a.as_str(), t.as_str())),
            _ => None,
        };
        let (response, should_exit) = {
            let mut guard = match shared_owner.lock() {
                Ok(g) => g,
                Err(_) => break,
            };
            dispatch_command(
                &parts,
                &mut guard,
                out_of_band_pk.as_deref(),
                true,
                ipc_pair,
                &mut stdin_active_nonce,
            )
        };
        let _ = writeln!(out, "{}", response);
        let _ = out.flush();
        if should_exit {
            break;
        }
    }

    // Host-tied lifecycle: on SHUTDOWN or stdin EOF, stop IPC listener and scrub all live memory!
    shutdown_flag.store(true, Ordering::SeqCst);
    if let Some(handle) = ipc_thread {
        let _ = handle.join();
    }
    if let Ok(mut guard) = shared_owner.lock() {
        if let Some(m) = guard.as_mut() {
            let _ = m.close_and_scrub_all();
        }
    };
}
