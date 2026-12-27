#![forbid(unsafe_code)]

use crate::ir::IrError;
use serde_json::Value;

pub const PASSIVE_THERMAL_READING_SCHEMA: &str = "galerina.passive-thermal-reading.v1";
pub const DEFAULT_MAX_SENSOR_AGE_MS: i32 = 5000;
pub const DEFAULT_PAUSE_TENTHS_C: i32 = 750;
pub const DEFAULT_HARD_STOP_TENTHS_C: i32 = 900;
pub const MIN_PLAUSIBLE_TEMP_TENTHS_C: i32 = -400;

#[derive(Debug, Clone)]
pub struct ThermalCheckResult {
    pub present: bool,
    pub verdict: i32,
    pub device_class: String,
    pub source: String,
    pub temp_tenths_c: i32,
    pub sensor_age_ms: i32,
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

/// Independently verify a passive, hardware-agnostic thermal reading (CPU, ARM, GPU, SoC, or multi).
/// Never requires HWiNFO or any vendor-specific privileged tool.
/// Fails closed:
///   - Missing reading when required => K3 0 UNKNOWN (withhold)
///   - Stale reading (sensor_age_ms > max_sensor_age_ms) => K3 0 UNKNOWN (withhold)
///   - Warm reading (pause_tenths_c <= temp < hard_stop_tenths_c) => K3 0 UNKNOWN (thermal pause)
///   - Unsafe / hard-stop (temp >= hard_stop_tenths_c) or invalid => K3 -1 DENY
pub fn verify_passive_thermal_reading(
    val: Option<&Value>,
    required: bool,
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
                device_class: "none".to_string(),
                source: "none".to_string(),
                temp_tenths_c: 0,
                sensor_age_ms: 0,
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
    let max_sensor_age_ms = opt_i32(obj, "max_sensor_age_ms", DEFAULT_MAX_SENSOR_AGE_MS)?;
    let pause_tenths_c = opt_i32(obj, "pause_tenths_c", DEFAULT_PAUSE_TENTHS_C)?;
    let hard_stop_tenths_c = opt_i32(obj, "hard_stop_tenths_c", DEFAULT_HARD_STOP_TENTHS_C)?;

    if max_sensor_age_ms <= 0 || pause_tenths_c <= 0 || hard_stop_tenths_c <= pause_tenths_c {
        return Err(IrError::Deny(
            "invalid thermal_reading thresholds (require positive age/pause and hard_stop > pause)"
                .to_string(),
        ));
    }
    if sensor_age_ms < 0 {
        return Err(IrError::Deny(format!(
            "negative thermal sensor_age_ms refused: {}",
            sensor_age_ms
        )));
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
    if sensor_age_ms > max_sensor_age_ms {
        return Err(IrError::Unknown(format!(
            "stale passive thermal reading withheld: {}ms > {}ms (K3 0 UNKNOWN)",
            sensor_age_ms, max_sensor_age_ms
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
        device_class: device_class.to_string(),
        source: source.to_string(),
        temp_tenths_c,
        sensor_age_ms,
        max_sensor_age_ms,
        pause_tenths_c,
        hard_stop_tenths_c,
    })
}
