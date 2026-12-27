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
    MemoryOwner, OwnerOutcome, SignedGrant, SignedRevocationSnapshot, K3_DENY, K3_UNKNOWN,
};
use std::env;
use std::io::{self, BufRead, Write};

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

fn main() {
    let out_of_band_pk = match load_out_of_band_pubkey() {
        Ok(pk) => pk,
        Err(reason) => {
            println!("{}", format_err(K3_DENY, reason));
            std::process::exit(1);
        }
    };
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());
    let mut owner: Option<MemoryOwner> = None;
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
            let _ = writeln!(out, "{}", format_err(K3_DENY, "LINE_TOO_LARGE"));
            let _ = out.flush();
            continue;
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.is_empty() {
            continue;
        }
        let parts: Vec<&str> = trimmed.split('\t').collect();
        let mut should_exit = false;
        let response = match parts[0] {
            "INIT" => {
                if owner.is_some() {
                    format_err(K3_DENY, "ALREADY_INITIALIZED")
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
                        let program_digest = parts[6].to_string();
                        MemoryOwner::with_config(
                            epoch,
                            init_id,
                            max_id,
                            max_bytes,
                            max_slots,
                            program_digest,
                            out_of_band_pk.as_deref(),
                        )
                    })();
                    match parsed {
                        Some(m) => {
                            let s = format_stats("INIT_OK", &m);
                            owner = Some(m);
                            s
                        }
                        None => format_err(K3_DENY, "INIT_PARAMS_INVALID"),
                    }
                }
            }
            "BEGIN_SESSION" => match owner.as_mut() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => {
                    if parts.len() > 1 {
                        format_err(K3_DENY, "CALLER_SUPPLIED_SESSION_NONCE_REFUSED")
                    } else {
                        format_outcome(&m.begin_session())
                    }
                }
            },
            "END_SESSION" => match owner.as_mut() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => {
                    if parts.len() != 2 {
                        format_err(K3_DENY, "END_SESSION_BAD_ARITY")
                    } else {
                        format_outcome(&m.end_session(parts[1]))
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
                            (Some(hid), Some(hep), Some(grant)) => {
                                format_outcome(&m.free(hid, hep, &grant))
                            }
                            _ => format_err(K3_UNKNOWN, "FREE_PARSE_ERROR"),
                        }
                    }
                }
            },
            "CLOSE_SESSION" => match owner.as_mut() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => format_outcome(&m.close_and_scrub_all()),
            },
            "SHUTDOWN" => {
                should_exit = true;
                match owner.as_mut() {
                    None => format_err(K3_DENY, "SHUTDOWN_NO_OWNER"),
                    Some(m) => format_outcome(&m.close_and_scrub_all()),
                }
            }
            "STATS" => match owner.as_ref() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => format_stats("STATS_OK", m),
            },
            _ => format_err(K3_DENY, "UNKNOWN_COMMAND"),
        };
        let _ = writeln!(out, "{}", response);
        let _ = out.flush();
        if should_exit {
            break;
        }
    }
}
