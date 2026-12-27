#![deny(unsafe_code)]

mod codegen;
mod ir;
mod thermal;
mod trampoline;

use crate::codegen::{compile_flow_cranelift, CRANELIFT_VERSION};
use crate::ir::{
    constant_time_eq_bytes, is_valid_hex_len, parse_module, validate_module, IrError,
};
use crate::thermal::{verify_passive_thermal_reading, TrustedThermalConfig};
use crate::trampoline::{run_native_code_wx, MAX_CODE_BYTES, MAX_STACK_LIMIT_BYTES};
use serde_json::{json, Value};
use std::io::{self, Read};

pub const MAX_STDIN_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_VECTORS: usize = 256;
pub const ATTESTATION_SCHEMA: &str = "galerina.native-verified-unit-attestation.v1";

fn fail_k3(k3_verdict: i32, msg: String) -> Value {
    json!({
        "ok": false,
        "k3_verdict": k3_verdict,
        "rust_self_verified": false,
        "error": msg,
        "cranelift_version": CRANELIFT_VERSION,
        "max_code_bytes": MAX_CODE_BYTES,
        "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
    })
}

fn verify_binding_envelope(
    req: &Value,
    module_gir_v2_hash: &str,
    canonical_module_sha256: &str,
) -> Result<(), IrError> {
    let att = match req.get("attestation") {
        Some(v) if v.is_object() => v,
        None => {
            return Err(IrError::Unknown(
                "missing Slice 87 binding attestation envelope (K3 0 UNKNOWN)".to_string(),
            ));
        }
        Some(_) => {
            return Err(IrError::Deny(
                "attestation must be a JSON object".to_string(),
            ));
        }
    };
    let schema = att.get("schema").and_then(|v| v.as_str()).unwrap_or("");
    if schema != ATTESTATION_SCHEMA {
        return Err(IrError::Deny(format!(
            "unsupported attestation schema: {}",
            schema
        )));
    }
    let backend = att.get("backend").and_then(|v| v.as_str()).unwrap_or("");
    if backend != "cranelift-aot" {
        return Err(IrError::Deny(format!(
            "attestation backend mismatch: expected cranelift-aot, got {}",
            backend
        )));
    }
    let post_opt = att
        .get("post_opt_verdict")
        .and_then(|v| v.as_i64())
        .unwrap_or(-1);
    if post_opt != 1 {
        return Err(IrError::Deny(format!(
            "attestation post_opt_verdict must be +1, got {}",
            post_opt
        )));
    }
    let unit_id = att.get("unit_id").and_then(|v| v.as_str()).unwrap_or("");
    if unit_id.is_empty() || unit_id.len() > 128 {
        return Err(IrError::Deny("invalid attestation unit_id".to_string()));
    }
    let unit_hmac = att
        .get("unit_hmac_sha256")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !is_valid_hex_len(unit_hmac, 64) {
        return Err(IrError::Deny(
            "attestation unit_hmac_sha256 must be 64 lowercase hex chars".to_string(),
        ));
    }
    let att_gir_hash = att
        .get("gir_v2_hash")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !is_valid_hex_len(att_gir_hash, 64)
        || !constant_time_eq_bytes(att_gir_hash.as_bytes(), module_gir_v2_hash.as_bytes())
    {
        return Err(IrError::Deny(
            "attestation gir_v2_hash does not match module.gir_v2_hash".to_string(),
        ));
    }
    let att_mod_sha = att
        .get("module_sha256")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !is_valid_hex_len(att_mod_sha, 64)
        || !constant_time_eq_bytes(att_mod_sha.as_bytes(), canonical_module_sha256.as_bytes())
    {
        return Err(IrError::Deny(
            "attestation module_sha256 does not match independently computed canonical module SHA-256"
                .to_string(),
        ));
    }
    Ok(())
}

fn run_request(req: &Value, thermal_config: &TrustedThermalConfig) -> Value {
    let mode = match req.get("mode").and_then(|v| v.as_str()) {
        Some(m) => m,
        None => return fail_k3(-1, "missing mode".to_string()),
    };
    let flow_name = match req.get("flow_name").and_then(|v| v.as_str()) {
        Some(f) if !f.is_empty() => f,
        _ => return fail_k3(-1, "missing flow_name".to_string()),
    };
    let target_triple = req.get("target_triple").and_then(|v| v.as_str());
    let opt_level = req
        .get("opt_level")
        .and_then(|v| v.as_str())
        .unwrap_or("speed");
    let module_val = match req.get("module") {
        Some(m) => m,
        None => return fail_k3(-1, "missing module".to_string()),
    };

    // 1. Parse module (missing secret_params => K3 0 UNKNOWN).
    let module = match parse_module(module_val) {
        Ok(m) => m,
        Err(e) => return fail_k3(e.k3_verdict(), e.message().to_string()),
    };

    // 2. Independently validate all structural, termination, acyclicity, secret taint,
    //    constant-time branchless, and no-secret-leak invariants inside Rust itself.
    let validated = match validate_module(&module) {
        Ok(v) => v,
        Err(e) => return fail_k3(e.k3_verdict(), e.message().to_string()),
    };

    // 3. Verify canonical program-binding attestation envelope (no env-var secrets).
    if let Err(e) = verify_binding_envelope(req, &module.gir_v2_hash, &validated.canonical_module_sha256)
    {
        return fail_k3(e.k3_verdict(), e.message().to_string());
    }

    // 4. Compile with Cranelift + run independent post-lowering CLIF scrub verifier.
    let compiled = match compile_flow_cranelift(
        &module,
        &validated,
        flow_name,
        target_triple,
        opt_level,
    ) {
        Ok(c) => c,
        Err(e) => return fail_k3(-1, e),
    };

    // 5 (Slice 94): Passive hardware-agnostic thermal check (required on compile_and_run; validated if provided on compile).
    let thermal_required = mode == "compile_and_run";
    let thermal = match verify_passive_thermal_reading(req.get("thermal_reading"), thermal_required, thermal_config) {
        Ok(t) => t,
        Err(e) => return fail_k3(e.k3_verdict(), e.message().to_string()),
    };

    match mode {
        "compile" => json!({
            "ok": true,
            "k3_verdict": 1,
            "rust_self_verified": true,
            "cfg_guards_verified": true,
            "entry_fuel_verified": true,
            "entry_thermal_verified": true,
            "loop_fuel_verified": true,
            "loop_thermal_verified": true,
            "all_exit_scrub_verified": true,
            "thermal_present": thermal.present,
            "thermal_verdict": thermal.verdict,
            "thermal_signature_verified": thermal.signature_verified,
            "thermal_device_class": thermal.device_class,
            "thermal_source": thermal.source,
            "thermal_max_sensor_age_ms": thermal.max_sensor_age_ms,
            "thermal_pause_tenths_c": thermal.pause_tenths_c,
            "thermal_hard_stop_tenths_c": thermal.hard_stop_tenths_c,
            "module_sha256": validated.canonical_module_sha256,
            "cranelift_version": CRANELIFT_VERSION,
            "target_triple": compiled.target_triple,
            "call_conv": compiled.call_conv,
            "opt_level": compiled.opt_level,
            "code_size_bytes": compiled.code.len(),
            "code_sha256": compiled.code_sha256,
            "obj_size_bytes": compiled.obj_bytes.len(),
            "obj_sha256": compiled.obj_sha256,
            "has_secrets": compiled.has_secrets,
            "secret_slot_count": compiled.secret_slot_count,
            "scrubbed_exit_count": compiled.scrubbed_exit_count,
            "required_exit_count": compiled.required_exit_count,
            "ct_branchless_verified": compiled.ct_branchless_verified,
            "scrub_readback_verified": compiled.scrub_readback_verified,
            "max_code_bytes": MAX_CODE_BYTES,
            "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
        }),
        "compile_and_run" => {
            let vectors = match req.get("vectors").and_then(|v| v.as_array()) {
                Some(v) => v,
                None => return fail_k3(-1, "missing vectors array".to_string()),
            };
            if vectors.len() > MAX_VECTORS {
                return fail_k3(
                    -1,
                    format!("vector count {} exceeds max {}", vectors.len(), MAX_VECTORS),
                );
            }
            let mid_readings_opt = match req.get("mid_thermal_readings") {
                None | Some(Value::Null) => None,
                Some(Value::Array(arr)) => Some(arr),
                Some(_) => return fail_k3(-1, "mid_thermal_readings must be an array".to_string()),
            };
            let mut results = Vec::with_capacity(vectors.len());
            let mut runtime_thermal_polls: usize = 1; // pre-execution verified sample
            for (idx, vec_val) in vectors.iter().enumerate() {
                // Slice 96: Re-verify authenticated thermal reading before EVERY vector execution
                // (checking both explicit mid_thermal_readings[idx] and live wall-clock freshness).
                if let Some(mid_arr) = mid_readings_opt {
                    let sample_opt = match mid_arr.get(idx) {
                        None | Some(Value::Null) => None,
                        Some(v) => Some(v),
                    };
                    runtime_thermal_polls += 1;
                    if let Err(e) = verify_passive_thermal_reading(sample_opt, true, thermal_config) {
                        results.clear();
                        return fail_k3(
                            e.k3_verdict(),
                            format!("mid-execution thermal stop at vector {}: {}", idx, e.message()),
                        );
                    }
                } else if idx > 0 {
                    runtime_thermal_polls += 1;
                    if let Err(e) = verify_passive_thermal_reading(req.get("thermal_reading"), true, thermal_config) {
                        results.clear();
                        return fail_k3(
                            e.k3_verdict(),
                            format!("mid-execution thermal freshness stop at vector {}: {}", idx, e.message()),
                        );
                    }
                }
                let fuel = match vec_val.get("fuel").and_then(|x| x.as_i64()) {
                    Some(f) => f,
                    None => {
                        results.clear();
                        return fail_k3(-1, "vector missing integer fuel".to_string());
                    }
                };
                let args_arr = match vec_val.get("args").and_then(|x| x.as_array()) {
                    Some(a) => a,
                    None => {
                        results.clear();
                        return fail_k3(-1, "vector missing args array".to_string());
                    }
                };
                let mut args = Vec::with_capacity(args_arr.len());
                for a in args_arr {
                    let n = match a.as_i64().and_then(|x| i32::try_from(x).ok()) {
                        Some(v) => v,
                        None => {
                            results.clear();
                            return fail_k3(-1, "vector arg must be i32".to_string());
                        }
                    };
                    args.push(n);
                }
                match run_native_code_wx(&compiled.code, fuel, &args) {
                    Ok(r) => results.push(r.to_json()),
                    Err(e) => {
                        results.clear();
                        return fail_k3(-1, e);
                    }
                }
            }
            // Slice 96: Mandatory post-execution authenticated thermal re-check before releasing results.
            let post_sample_opt = match req.get("post_thermal_reading") {
                Some(Value::Null) => None,
                Some(v) => Some(v),
                None => req.get("thermal_reading"),
            };
            runtime_thermal_polls += 1;
            let post_thermal = match verify_passive_thermal_reading(post_sample_opt, true, thermal_config) {
                Ok(t) => t,
                Err(e) => {
                    results.clear();
                    return fail_k3(
                        e.k3_verdict(),
                        format!("post-execution thermal stop (results withheld): {}", e.message()),
                    );
                }
            };
            json!({
                "ok": true,
                "k3_verdict": 1,
                "rust_self_verified": true,
                "cfg_guards_verified": true,
                "entry_fuel_verified": true,
                "entry_thermal_verified": true,
                "loop_fuel_verified": true,
                "loop_thermal_verified": true,
                "all_exit_scrub_verified": true,
                "thermal_verdict": thermal.verdict,
                "thermal_signature_verified": thermal.signature_verified,
                "thermal_effective_age_ms": thermal.effective_age_ms,
                "thermal_device_class": thermal.device_class,
                "thermal_source": thermal.source,
                "thermal_temp_tenths_c": thermal.temp_tenths_c,
                "thermal_sensor_age_ms": thermal.sensor_age_ms,
                "runtime_thermal_verified": true,
                "runtime_thermal_polls": runtime_thermal_polls,
                "post_thermal_verdict": post_thermal.verdict,
                "module_sha256": validated.canonical_module_sha256,
                "cranelift_version": CRANELIFT_VERSION,
                "target_triple": compiled.target_triple,
                "call_conv": compiled.call_conv,
                "opt_level": compiled.opt_level,
                "code_size_bytes": compiled.code.len(),
                "code_sha256": compiled.code_sha256,
                "obj_size_bytes": compiled.obj_bytes.len(),
                "obj_sha256": compiled.obj_sha256,
                "has_secrets": compiled.has_secrets,
                "secret_slot_count": compiled.secret_slot_count,
                "scrubbed_exit_count": compiled.scrubbed_exit_count,
                "required_exit_count": compiled.required_exit_count,
                "ct_branchless_verified": compiled.ct_branchless_verified,
                "scrub_readback_verified": compiled.scrub_readback_verified,
                "max_code_bytes": MAX_CODE_BYTES,
                "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
                "results": results,
            })
        }
        other => fail_k3(-1, format!("unsupported mode: {}", other)),
    }
}

fn parse_trusted_thermal_config() -> Result<TrustedThermalConfig, String> {
    let mut trusted_sensor_pubkey_hex: Option<String> = std::env::var("GALERINA_TRUSTED_SENSOR_PUBKEY_HEX")
        .ok()
        .filter(|s| !s.is_empty());
    let mut expected_nonce: Option<String> = None;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--trusted-sensor-pubkey-hex" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--trusted-sensor-pubkey-hex requires a value".to_string())?;
                trusted_sensor_pubkey_hex = Some(val);
            }
            "--expected-thermal-nonce" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--expected-thermal-nonce requires a value".to_string())?;
                expected_nonce = Some(val);
            }
            other => {
                return Err(format!("unsupported CLI argument: {}", other));
            }
        }
    }
    Ok(TrustedThermalConfig {
        trusted_sensor_pubkey_hex,
        expected_nonce,
    })
}

fn main() {
    let thermal_config = match parse_trusted_thermal_config() {
        Ok(c) => c,
        Err(e) => {
            println!("{}", fail_k3(-1, e));
            std::process::exit(1);
        }
    };
    let mut buf = Vec::new();
    let mut limited = io::stdin().take((MAX_STDIN_BYTES + 1) as u64);
    if let Err(e) = limited.read_to_end(&mut buf) {
        println!("{}", fail_k3(-1, format!("stdin read error: {}", e)));
        std::process::exit(1);
    }
    if buf.len() > MAX_STDIN_BYTES {
        println!(
            "{}",
            fail_k3(
                -1,
                format!("stdin payload exceeds max {} bytes", MAX_STDIN_BYTES)
            )
        );
        std::process::exit(1);
    }
    let input = match String::from_utf8(buf) {
        Ok(s) => s,
        Err(e) => {
            println!("{}", fail_k3(-1, format!("invalid UTF-8 stdin: {}", e)));
            std::process::exit(1);
        }
    };
    let req: Value = match serde_json::from_str(&input) {
        Ok(r) => r,
        Err(e) => {
            println!("{}", fail_k3(-1, format!("json parse error: {}", e)));
            std::process::exit(1);
        }
    };
    let resp = run_request(&req, &thermal_config);
    let ok = resp.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
    println!("{}", resp);
    if !ok {
        std::process::exit(1);
    }
}
