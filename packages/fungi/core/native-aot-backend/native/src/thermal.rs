#![forbid(unsafe_code)]

use crate::ir::IrError;
use ed25519_dalek::{Signature, VerifyingKey};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

pub const PASSIVE_THERMAL_READING_SCHEMA: &str = "galerina.passive-thermal-reading.v1";
pub const DEFAULT_MAX_SENSOR_AGE_MS: i32 = 5000;
pub const DEFAULT_PAUSE_TENTHS_C: i32 = 750;
pub const DEFAULT_HARD_STOP_TENTHS_C: i32 = 900;
pub const MIN_PLAUSIBLE_TEMP_TENTHS_C: i32 = -400;
pub const MAX_FUTURE_CLOCK_SKEW_MS: i64 = 1000;

/// RFC 8410 DER prefix for an Ed25519 SubjectPublicKeyInfo (12 bytes + 32-byte raw key = 44 bytes).
const ED25519_SPKI_PREFIX: [u8; 12] = [
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
];

/// Forbidden self-supplied key fields inside thermal_reading (never trust a key supplied by the reading).
const FORBIDDEN_READING_KEY_FIELDS: [&str; 8] = [
    "public_key",
    "pubkey",
    "sensor_public_key",
    "sensor_pubkey_hex",
    "spki",
    "jwk",
    "cert",
    "certificate",
];

#[derive(Debug, Clone)]
pub struct TrustedThermalConfig {
    pub trusted_sensor_pubkey_hex: Option<String>,
    pub expected_nonce: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ThermalCheckResult {
    pub present: bool,
    pub verdict: i32,
    pub signature_verified: bool,
    pub device_class: String,
    pub source: String,
    pub temp_tenths_c: i32,
    pub sensor_age_ms: i32,
    pub effective_age_ms: i32,
    pub max_sensor_age_ms: i32,
    pub pause_tenths_c: i32,
    pub hard_stop_tenths_c: i32,
}

fn is_valid_device_class(s: &str) -> bool {
    matches!(s, "cpu" | "arm" | "gpu" | "soc" | "multi")
}

fn is_valid_source_id(s: &str) -> bool {
    if s.is_empty() || s.len() > 64 {
        return false;
    }
    s.bytes()
        .all(|b| matches!(b, b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'_' | b'-' | b'.'))
}

fn is_valid_nonce(s: &str) -> bool {
    if s.is_empty() || s.len() > 128 {
        return false;
    }
    s.bytes()
        .all(|b| matches!(b, b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'_' | b'-'))
}

fn is_lower_hex_len(s: &str, expected_len: usize) -> bool {
    if s.len() != expected_len {
        return false;
    }
    s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn decode_hex_32(s: &str) -> Result<[u8; 32], IrError> {
    if !is_lower_hex_len(s, 64) {
        return Err(IrError::Deny(
            "trusted sensor public key must be 64 lowercase hex chars (32-byte Ed25519 key)"
                .to_string(),
        ));
    }
    let bytes = s.as_bytes();
    let mut out = [0u8; 32];
    for i in 0..32 {
        let hi = match bytes[2 * i] {
            b'0'..=b'9' => bytes[2 * i] - b'0',
            b'a'..=b'f' => bytes[2 * i] - b'a' + 10,
            _ => unreachable!(),
        };
        let lo = match bytes[2 * i + 1] {
            b'0'..=b'9' => bytes[2 * i + 1] - b'0',
            b'a'..=b'f' => bytes[2 * i + 1] - b'a' + 10,
            _ => unreachable!(),
        };
        out[i] = (hi << 4) | lo;
    }
    Ok(out)
}

fn b64_val(b: u8) -> Option<u8> {
    match b {
        b'A'..=b'Z' => Some(b - b'A'),
        b'a'..=b'z' => Some(b - b'a' + 26),
        b'0'..=b'9' => Some(b - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

/// Strict RFC 4648 base64 decoder for a 64-byte Ed25519 signature (88 chars, ending with "==").
/// Rejects non-canonical padding bits so signature encodings cannot be malleated.
fn decode_ed25519_sig_b64(s: &str) -> Result<[u8; 64], IrError> {
    let bytes = s.as_bytes();
    if bytes.len() != 88 || bytes[86] != b'=' || bytes[87] != b'=' {
        return Err(IrError::Deny(
            "invalid thermal_reading signature_ed25519 (expected 88-char base64 for 64-byte Ed25519 signature)"
                .to_string(),
        ));
    }
    let mut out = [0u8; 64];
    // First 21 full 4-char groups => 63 bytes
    for g in 0..21 {
        let i = g * 4;
        let v0 = b64_val(bytes[i]).ok_or_else(|| IrError::Deny("invalid base64 char in signature_ed25519".to_string()))?;
        let v1 = b64_val(bytes[i + 1]).ok_or_else(|| IrError::Deny("invalid base64 char in signature_ed25519".to_string()))?;
        let v2 = b64_val(bytes[i + 2]).ok_or_else(|| IrError::Deny("invalid base64 char in signature_ed25519".to_string()))?;
        let v3 = b64_val(bytes[i + 3]).ok_or_else(|| IrError::Deny("invalid base64 char in signature_ed25519".to_string()))?;
        let o = g * 3;
        out[o] = (v0 << 2) | (v1 >> 4);
        out[o + 1] = ((v1 & 0x0f) << 4) | (v2 >> 2);
        out[o + 2] = ((v2 & 0x03) << 6) | v3;
    }
    // Final 2 chars + "==" => 64th byte; low 4 bits of v1 must be 0 for canonical base64.
    let v0 = b64_val(bytes[84]).ok_or_else(|| IrError::Deny("invalid base64 char in signature_ed25519".to_string()))?;
    let v1 = b64_val(bytes[85]).ok_or_else(|| IrError::Deny("invalid base64 char in signature_ed25519".to_string()))?;
    if (v1 & 0x0f) != 0 {
        return Err(IrError::Deny(
            "non-canonical base64 padding bits in signature_ed25519".to_string(),
        ));
    }
    out[63] = (v0 << 2) | (v1 >> 4);
    Ok(out)
}

fn compute_sensor_key_id_from_raw(raw_pubkey: &[u8; 32]) -> String {
    let mut spki = [0u8; 44];
    spki[..12].copy_from_slice(&ED25519_SPKI_PREFIX);
    spki[12..].copy_from_slice(raw_pubkey);
    let mut hasher = Sha256::new();
    hasher.update(spki);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(16);
    for b in &digest[..8] {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{:02x}", b);
    }
    hex
}

fn push_framed(out: &mut String, val: &str) {
    out.push_str(&val.len().to_string());
    out.push(':');
    out.push_str(val);
    out.push('\n');
}

pub fn build_passive_thermal_reading_preimage(
    device_class: &str,
    source: &str,
    temp_tenths_c: i32,
    sensor_age_ms: i32,
    sampled_at_ms: i64,
    max_sensor_age_ms: i32,
    pause_tenths_c: i32,
    hard_stop_tenths_c: i32,
    nonce: &str,
    sensor_key_id: &str,
) -> String {
    let mut preimage = String::with_capacity(288);
    preimage.push_str(PASSIVE_THERMAL_READING_SCHEMA);
    preimage.push('\n');
    push_framed(&mut preimage, device_class);
    push_framed(&mut preimage, source);
    push_framed(&mut preimage, &temp_tenths_c.to_string());
    push_framed(&mut preimage, &sensor_age_ms.to_string());
    push_framed(&mut preimage, &sampled_at_ms.to_string());
    push_framed(&mut preimage, &max_sensor_age_ms.to_string());
    push_framed(&mut preimage, &pause_tenths_c.to_string());
    push_framed(&mut preimage, &hard_stop_tenths_c.to_string());
    push_framed(&mut preimage, nonce);
    push_framed(&mut preimage, sensor_key_id);
    preimage
}

pub fn sha256_hex_str(s: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(s.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{:02x}", b);
    }
    hex
}

fn opt_i32(v: &Value, field: &str, default_val: i32) -> Result<i32, IrError> {
    match v.get(field) {
        None => Ok(default_val),
        Some(x) => {
            let n = x.as_i64().ok_or_else(|| {
                IrError::Deny(format!("thermal_reading field {} must be integer", field))
            })?;
            i32::try_from(n).map_err(|_| {
                IrError::Deny(format!("thermal_reading field {} out of i32 range", field))
            })
        }
    }
}

fn req_i32_field(v: &Value, field: &str) -> Result<i32, IrError> {
    let n = v
        .get(field)
        .and_then(|x| x.as_i64())
        .ok_or_else(|| {
            IrError::Deny(format!(
                "thermal_reading missing or non-integer field: {}",
                field
            ))
        })?;
    i32::try_from(n)
        .map_err(|_| IrError::Deny(format!("thermal_reading field {} out of i32 range", field)))
}

fn req_i64_field(v: &Value, field: &str) -> Result<i64, IrError> {
    v.get(field)
        .and_then(|x| x.as_i64())
        .ok_or_else(|| {
            IrError::Deny(format!(
                "thermal_reading missing or non-integer field: {}",
                field
            ))
        })
}

fn current_epoch_ms() -> Result<i64, IrError> {
    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| IrError::Unknown("system clock before UNIX_EPOCH (K3 0 UNKNOWN)".to_string()))?;
    i64::try_from(dur.as_millis())
        .map_err(|_| IrError::Unknown("system clock epoch ms overflow (K3 0 UNKNOWN)".to_string()))
}

/// Independently verify a passive, hardware-agnostic thermal reading (CPU, ARM, GPU, SoC, or multi).
/// Never requires HWiNFO or any vendor-specific privileged tool.
/// Slice 95 hardening:
///   1. Readings may NEVER loosen default safety ceilings (5000ms, 75.0C pause, 90.0C hard stop);
///      only stricter-or-equal limits are permitted.
///   2. Authenticated hardware-sensor Ed25519 signature (verified via ed25519-dalek verify_strict)
///      against an out-of-band trusted public key (CLI flag / env var — NEVER from thermal_reading)
///      is required by default: missing key or missing signature => K3 0 UNKNOWN (withhold);
///      invalid/mismatched/self-supplied key => K3 -1 DENY.
///   3. Replay-resistant wall-clock freshness: signed sampled_at_ms is checked against the system
///      clock (effective_age_ms = max(sensor_age_ms, now_ms - sampled_at_ms) <= max_sensor_age_ms),
///      so a signed reading cannot be replayed indefinitely.
pub fn verify_passive_thermal_reading(
    val: Option<&Value>,
    required: bool,
    config: &TrustedThermalConfig,
) -> Result<ThermalCheckResult, IrError> {
    let obj = match val {
        None => {
            if required {
                return Err(IrError::Unknown(
                    "missing passive thermal reading before native execution (K3 0 UNKNOWN; fail-closed)"
                        .to_string(),
                ));
            }
            return Ok(ThermalCheckResult {
                present: false,
                verdict: 0,
                signature_verified: false,
                device_class: "none".to_string(),
                source: "none".to_string(),
                temp_tenths_c: 0,
                sensor_age_ms: 0,
                effective_age_ms: 0,
                max_sensor_age_ms: DEFAULT_MAX_SENSOR_AGE_MS,
                pause_tenths_c: DEFAULT_PAUSE_TENTHS_C,
                hard_stop_tenths_c: DEFAULT_HARD_STOP_TENTHS_C,
            });
        }
        Some(v) if v.is_object() => v,
        Some(_) => {
            return Err(IrError::Deny(
                "thermal_reading must be a JSON object".to_string(),
            ));
        }
    };

    // Refuse any self-supplied public key or certificate inside the thermal reading.
    for key_field in FORBIDDEN_READING_KEY_FIELDS {
        if obj.get(key_field).is_some() {
            return Err(IrError::Deny(format!(
                "thermal_reading must not supply its own trust anchor field: {}",
                key_field
            )));
        }
    }

    let schema = obj.get("schema").and_then(|v| v.as_str()).unwrap_or("");
    if schema != PASSIVE_THERMAL_READING_SCHEMA {
        return Err(IrError::Deny(format!(
            "unsupported thermal_reading schema: {}",
            schema
        )));
    }
    let device_class = obj
        .get("device_class")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !is_valid_device_class(device_class) {
        return Err(IrError::Deny(format!(
            "unsupported thermal_reading device_class (expected cpu|arm|gpu|soc|multi): {}",
            device_class
        )));
    }
    let source = obj.get("source").and_then(|v| v.as_str()).unwrap_or("");
    if !is_valid_source_id(source) {
        return Err(IrError::Deny(
            "invalid or empty thermal_reading source identifier".to_string(),
        ));
    }

    let temp_tenths_c = req_i32_field(obj, "temp_tenths_c")?;
    let sensor_age_ms = req_i32_field(obj, "sensor_age_ms")?;
    let sampled_at_ms = req_i64_field(obj, "sampled_at_ms")?;
    let max_sensor_age_ms = opt_i32(obj, "max_sensor_age_ms", DEFAULT_MAX_SENSOR_AGE_MS)?;
    let pause_tenths_c = opt_i32(obj, "pause_tenths_c", DEFAULT_PAUSE_TENTHS_C)?;
    let hard_stop_tenths_c = opt_i32(obj, "hard_stop_tenths_c", DEFAULT_HARD_STOP_TENTHS_C)?;

    if max_sensor_age_ms <= 0
        || max_sensor_age_ms > DEFAULT_MAX_SENSOR_AGE_MS
        || pause_tenths_c <= 0
        || pause_tenths_c > DEFAULT_PAUSE_TENTHS_C
        || hard_stop_tenths_c <= pause_tenths_c
        || hard_stop_tenths_c > DEFAULT_HARD_STOP_TENTHS_C
    {
        return Err(IrError::Deny(
            "thermal_reading thresholds invalid or looser than safety ceilings (max 5000ms, 75.0C pause, 90.0C hard stop)"
                .to_string(),
        ));
    }
    if sensor_age_ms < 0 {
        return Err(IrError::Deny(format!(
            "negative thermal sensor_age_ms refused: {}",
            sensor_age_ms
        )));
    }
    if sampled_at_ms <= 0 {
        return Err(IrError::Deny(
            "thermal_reading sampled_at_ms must be positive UTC epoch milliseconds".to_string(),
        ));
    }
    if temp_tenths_c < MIN_PLAUSIBLE_TEMP_TENTHS_C {
        return Err(IrError::Deny(format!(
            "physically implausible thermal reading refused: {} tenths C",
            temp_tenths_c
        )));
    }
    if temp_tenths_c >= hard_stop_tenths_c {
        return Err(IrError::Deny(format!(
            "thermal hard-stop refused: {} tenths C >= {} tenths C ({} via {})",
            temp_tenths_c, hard_stop_tenths_c, device_class, source
        )));
    }

    // Require authenticated hardware sensor signature fields by default.
    let nonce = match obj.get("nonce") {
        None | Some(Value::Null) => {
            return Err(IrError::Unknown(
                "missing thermal_reading nonce (authenticated sensor reading required; K3 0 UNKNOWN)"
                    .to_string(),
            ));
        }
        Some(v) => v.as_str().ok_or_else(|| {
            IrError::Deny("thermal_reading nonce must be a string".to_string())
        })?,
    };
    let sensor_key_id = match obj.get("sensor_key_id") {
        None | Some(Value::Null) => {
            return Err(IrError::Unknown(
                "missing thermal_reading sensor_key_id (authenticated sensor reading required; K3 0 UNKNOWN)"
                    .to_string(),
            ));
        }
        Some(v) => v.as_str().ok_or_else(|| {
            IrError::Deny("thermal_reading sensor_key_id must be a string".to_string())
        })?,
    };
    let signature_ed25519 = match obj.get("signature_ed25519") {
        None | Some(Value::Null) => {
            return Err(IrError::Unknown(
                "missing thermal_reading signature_ed25519 (authenticated sensor reading required; K3 0 UNKNOWN)"
                    .to_string(),
            ));
        }
        Some(v) => v.as_str().ok_or_else(|| {
            IrError::Deny("thermal_reading signature_ed25519 must be a string".to_string())
        })?,
    };
    let reading_sha256 = match obj.get("reading_sha256") {
        None | Some(Value::Null) => {
            return Err(IrError::Unknown(
                "missing thermal_reading reading_sha256 (authenticated sensor reading required; K3 0 UNKNOWN)"
                    .to_string(),
            ));
        }
        Some(v) => v.as_str().ok_or_else(|| {
            IrError::Deny("thermal_reading reading_sha256 must be a string".to_string())
        })?,
    };

    if !is_valid_nonce(nonce) {
        return Err(IrError::Deny(
            "invalid thermal_reading nonce format".to_string(),
        ));
    }
    if let Some(ref exp_nonce) = config.expected_nonce {
        if nonce != exp_nonce {
            return Err(IrError::Deny(
                "thermal_reading nonce does not match expected execution challenge nonce"
                    .to_string(),
            ));
        }
    }
    if !is_lower_hex_len(sensor_key_id, 16) {
        return Err(IrError::Deny(
            "invalid thermal_reading sensor_key_id (expected 16 lowercase hex chars)".to_string(),
        ));
    }
    let sig_bytes = decode_ed25519_sig_b64(signature_ed25519)?;
    if !is_lower_hex_len(reading_sha256, 64) {
        return Err(IrError::Deny(
            "invalid thermal_reading reading_sha256 (expected 64 lowercase hex chars)".to_string(),
        ));
    }

    let preimage = build_passive_thermal_reading_preimage(
        device_class,
        source,
        temp_tenths_c,
        sensor_age_ms,
        sampled_at_ms,
        max_sensor_age_ms,
        pause_tenths_c,
        hard_stop_tenths_c,
        nonce,
        sensor_key_id,
    );
    let expected_digest = sha256_hex_str(&preimage);
    if reading_sha256 != expected_digest {
        return Err(IrError::Deny(
            "thermal_reading reading_sha256 failed independent Rust canonical recomputation"
                .to_string(),
        ));
    }

    // Require an out-of-band trusted Ed25519 sensor public key; if absent, withhold (K3 0 UNKNOWN).
    let trusted_hex = match config.trusted_sensor_pubkey_hex {
        Some(ref h) if !h.is_empty() => h,
        _ => {
            return Err(IrError::Unknown(
                "no trusted hardware sensor public key configured (pass --trusted-sensor-pubkey-hex or GALERINA_TRUSTED_SENSOR_PUBKEY_HEX; K3 0 UNKNOWN)"
                    .to_string(),
            ));
        }
    };
    let raw_pubkey = decode_hex_32(trusted_hex)?;
    let expected_key_id = compute_sensor_key_id_from_raw(&raw_pubkey);
    if sensor_key_id != expected_key_id {
        return Err(IrError::Deny(
            "thermal_reading sensor_key_id does not match configured trusted sensor public key"
                .to_string(),
        ));
    }
    let verifying_key = VerifyingKey::from_bytes(&raw_pubkey).map_err(|_| {
        IrError::Deny("configured trusted sensor public key is not a valid Ed25519 point".to_string())
    })?;
    let signature = Signature::from_bytes(&sig_bytes);
    verifying_key
        .verify_strict(preimage.as_bytes(), &signature)
        .map_err(|_| {
            IrError::Deny(
                "thermal_reading Ed25519 signature failed strict cryptographic verification"
                    .to_string(),
            )
        })?;

    // Replay-resistant wall-clock freshness check against signed sampled_at_ms.
    let now_ms = current_epoch_ms()?;
    if sampled_at_ms > now_ms + MAX_FUTURE_CLOCK_SKEW_MS {
        return Err(IrError::Deny(format!(
            "thermal_reading sampled_at_ms is in the future ({}ms > {}ms + {}ms skew)",
            sampled_at_ms, now_ms, MAX_FUTURE_CLOCK_SKEW_MS
        )));
    }
    let wall_age_i64 = if now_ms > sampled_at_ms {
        now_ms - sampled_at_ms
    } else {
        0
    };
    let wall_age_ms = i32::try_from(wall_age_i64).unwrap_or(i32::MAX);
    let effective_age_ms = sensor_age_ms.max(wall_age_ms);
    if effective_age_ms > max_sensor_age_ms {
        return Err(IrError::Unknown(format!(
            "stale or replayed passive thermal reading withheld: effective age {}ms (sensor {}ms, wall {}ms) > {}ms (K3 0 UNKNOWN)",
            effective_age_ms, sensor_age_ms, wall_age_ms, max_sensor_age_ms
        )));
    }
    if temp_tenths_c >= pause_tenths_c {
        return Err(IrError::Unknown(format!(
            "thermal pause withheld: {} tenths C >= {} tenths C ({} via {}; K3 0 UNKNOWN)",
            temp_tenths_c, pause_tenths_c, device_class, source
        )));
    }

    Ok(ThermalCheckResult {
        present: true,
        verdict: 1,
        signature_verified: true,
        device_class: device_class.to_string(),
        source: source.to_string(),
        temp_tenths_c,
        sensor_age_ms,
        effective_age_ms,
        max_sensor_age_ms,
        pause_tenths_c,
        hard_stop_tenths_c,
    })
}
