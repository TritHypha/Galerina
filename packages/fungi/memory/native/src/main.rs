#![forbid(unsafe_code)]

//! Minimal stdin/stdout line-protocol runner for galerina-memory-owner (zero external crates).
//! Protocol: galerina.secure-memory-handle.v1 (one TAB-delimited command per line, one JSON line out).
//! Commands:
//!   INIT	<epoch>	<initial_handle_id>	<max_handle_id>	<max_alloc_bytes>	<max_slots>
//!   ALLOC	<bytes>	<caller_id>	<perm_mask>	<grant_epoch>	<fresh>	<revoked>	<effect_auth>	<evidence>
//!   WRITE	<handle_id>	<handle_epoch>	<offset>	<hex_bytes>	<caller_id>	<perm_mask>	<grant_epoch>	<fresh>	<revoked>	<effect_auth>	<evidence>
//!   READ	<handle_id>	<handle_epoch>	<offset>	<req_len>	<caller_id>	<perm_mask>	<grant_epoch>	<fresh>	<revoked>	<effect_auth>	<evidence>
//!   FREE	<handle_id>	<handle_epoch>	<caller_id>	<perm_mask>	<grant_epoch>	<fresh>	<revoked>	<effect_auth>	<evidence>
//!   STATS

use galerina_memory_owner::{CallerGrant, MemoryOwner, OwnerOutcome, K3_DENY, K3_UNKNOWN};
use std::io::{self, BufRead, Write};

const MAX_LINE_BYTES: usize = 262_144;
const MAX_COMMANDS: usize = 1024;

fn parse_bool01(s: &str) -> Option<bool> {
    match s {
        "0" => Some(false),
        "1" => Some(true),
        _ => None,
    }
}

fn parse_grant(fields: &[&str]) -> Option<CallerGrant> {
    if fields.len() != 7 {
        return None;
    }
    Some(CallerGrant {
        caller_id: fields[0].parse().ok()?,
        perm_mask: fields[1].parse().ok()?,
        grant_epoch: fields[2].parse().ok()?,
        fresh: parse_bool01(fields[3])?,
        revoked: parse_bool01(fields[4])?,
        effect_auth: fields[5].parse().ok()?,
        evidence: parse_bool01(fields[6])?,
    })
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
    let hid = match o.handle_id {
        Some(v) => format!("\"{}\"", v),
        None => "null".to_string(),
    };
    let hep = match o.handle_epoch {
        Some(v) => format!("\"{}\"", v),
        None => "null".to_string(),
    };
    format!(
        "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":{},\"reason\":\"{}\",\"handle_id\":{},\"handle_epoch\":{},\"data_hex\":\"{}\",\"written_bytes\":{},\"erased_bytes\":{},\"erase_verified\":{},\"handle_table_private\":true}}",
        o.k3,
        o.reason,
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
        "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":{},\"reason\":\"{}\",\"handle_id\":null,\"handle_epoch\":null,\"data_hex\":\"\",\"written_bytes\":0,\"erased_bytes\":0,\"erase_verified\":false,\"handle_table_private\":true}}",
        k3, reason
    )
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());
    let mut owner: Option<MemoryOwner> = None;
    let mut count: usize = 0;

    for line_res in stdin.lock().lines() {
        count += 1;
        if count > MAX_COMMANDS {
            let _ = writeln!(out, "{}", format_err(K3_DENY, "COMMAND_LIMIT_EXCEEDED"));
            break;
        }
        let Ok(line) = line_res else {
            let _ = writeln!(out, "{}", format_err(K3_UNKNOWN, "STDIN_READ_ERROR"));
            break;
        };
        if line.len() > MAX_LINE_BYTES {
            let _ = writeln!(out, "{}", format_err(K3_DENY, "LINE_TOO_LARGE"));
            continue;
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.is_empty() {
            continue;
        }
        let parts: Vec<&str> = trimmed.split('\t').collect();
        let response = match parts[0] {
            "INIT" => {
                if owner.is_some() {
                    format_err(K3_DENY, "ALREADY_INITIALIZED")
                } else if parts.len() != 6 {
                    format_err(K3_DENY, "INIT_BAD_ARITY")
                } else {
                    let parsed = (|| -> Option<MemoryOwner> {
                        let epoch: u64 = parts[1].parse().ok()?;
                        let init_id: u64 = parts[2].parse().ok()?;
                        let max_id: u64 = parts[3].parse().ok()?;
                        let max_bytes: usize = parts[4].parse().ok()?;
                        let max_slots: usize = parts[5].parse().ok()?;
                        MemoryOwner::with_handle_bounds(epoch, init_id, max_id, max_bytes, max_slots)
                    })();
                    match parsed {
                        Some(m) => {
                            let st = m.stats();
                            owner = Some(m);
                            format!(
                                "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":1,\"reason\":\"INIT_OK\",\"owner_epoch\":\"{}\",\"live_slots\":{},\"max_slots\":{},\"max_alloc_bytes\":{},\"exhausted\":{},\"handle_table_private\":true}}",
                                st.owner_epoch, st.live_slots, st.max_slots, st.max_alloc_bytes, st.exhausted
                            )
                        }
                        None => format_err(K3_DENY, "INIT_PARAMS_INVALID"),
                    }
                }
            }
            "ALLOC" => match owner.as_mut() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => {
                    if parts.len() != 9 {
                        format_err(K3_DENY, "ALLOC_BAD_ARITY")
                    } else {
                        match (parts[1].parse::<usize>().ok(), parse_grant(&parts[2..9])) {
                            (Some(bytes), Some(grant)) => format_outcome(&m.alloc(bytes, &grant)),
                            _ => format_err(K3_UNKNOWN, "ALLOC_PARSE_ERROR"),
                        }
                    }
                }
            },
            "WRITE" => match owner.as_mut() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => {
                    if parts.len() != 12 {
                        format_err(K3_DENY, "WRITE_BAD_ARITY")
                    } else {
                        match (
                            parts[1].parse::<u64>().ok(),
                            parts[2].parse::<u64>().ok(),
                            parts[3].parse::<usize>().ok(),
                            decode_hex(parts[4]),
                            parse_grant(&parts[5..12]),
                        ) {
                            (Some(hid), Some(hep), Some(off), Some(data), Some(grant)) => {
                                format_outcome(&m.write(hid, hep, off, &data, &grant))
                            }
                            _ => format_err(K3_UNKNOWN, "WRITE_PARSE_ERROR"),
                        }
                    }
                }
            },
            "READ" => match owner.as_ref() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => {
                    if parts.len() != 12 {
                        format_err(K3_DENY, "READ_BAD_ARITY")
                    } else {
                        match (
                            parts[1].parse::<u64>().ok(),
                            parts[2].parse::<u64>().ok(),
                            parts[3].parse::<usize>().ok(),
                            parts[4].parse::<usize>().ok(),
                            parse_grant(&parts[5..12]),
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
                    if parts.len() != 10 {
                        format_err(K3_DENY, "FREE_BAD_ARITY")
                    } else {
                        match (
                            parts[1].parse::<u64>().ok(),
                            parts[2].parse::<u64>().ok(),
                            parse_grant(&parts[3..10]),
                        ) {
                            (Some(hid), Some(hep), Some(grant)) => {
                                format_outcome(&m.free(hid, hep, &grant))
                            }
                            _ => format_err(K3_UNKNOWN, "FREE_PARSE_ERROR"),
                        }
                    }
                }
            },
            "STATS" => match owner.as_ref() {
                None => format_err(K3_DENY, "OWNER_NOT_INITIALIZED"),
                Some(m) => {
                    let st = m.stats();
                    format!(
                        "{{\"schema\":\"galerina.secure-memory-handle.v1\",\"k3\":1,\"reason\":\"STATS_OK\",\"owner_epoch\":\"{}\",\"live_slots\":{},\"max_slots\":{},\"max_alloc_bytes\":{},\"exhausted\":{},\"handle_table_private\":true}}",
                        st.owner_epoch, st.live_slots, st.max_slots, st.max_alloc_bytes, st.exhausted
                    )
                }
            },
            _ => format_err(K3_DENY, "UNKNOWN_COMMAND"),
        };
        let _ = writeln!(out, "{}", response);
        let _ = out.flush();
    }
}
