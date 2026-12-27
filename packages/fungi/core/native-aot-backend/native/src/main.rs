#![deny(unsafe_code)]

mod codegen;
mod ir;
mod mem_hostcall;
mod thermal;
mod trampoline;

use crate::codegen::{compile_flow_cranelift, CRANELIFT_VERSION};
use crate::ir::{
    constant_time_eq_bytes, is_valid_hex_len, parse_module, validate_module, IrError,
};
use crate::thermal::{verify_passive_thermal_reading, TrustedThermalConfig};
use crate::trampoline::{run_native_code_wx, MAX_CODE_BYTES, MAX_STACK_LIMIT_BYTES};
use serde_json::{json, Value};
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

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

fn fail_k3_supervised(
    k3_verdict: i32,
    msg: String,
    supervisor_polls: usize,
    cooperative_stop_used: bool,
    hard_kill_fallback_used: bool,
    secret_erasure_verified: bool,
    secret_erasure_mode: &str,
) -> Value {
    json!({
        "ok": false,
        "k3_verdict": k3_verdict,
        "rust_self_verified": false,
        "rust_self_supervised": true,
        "supervisor_polls": supervisor_polls,
        "cooperative_stop_used": cooperative_stop_used,
        "hard_kill_fallback_used": hard_kill_fallback_used,
        "secret_erasure_verified": secret_erasure_verified,
        "secret_erasure_mode": secret_erasure_mode,
        "error": msg,
        "cranelift_version": CRANELIFT_VERSION,
        "max_code_bytes": MAX_CODE_BYTES,
        "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
    })
}

#[derive(Debug, Clone)]
struct CliOptions {
    thermal_config: TrustedThermalConfig,
    worker_internal: bool,
    stop_signal_file: Option<String>,
    thermal_feed_file: Option<String>,
    supervisor_poll_ms: u64,
    stop_grace_ms: u64,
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

fn run_request(req: &Value, opts: &CliOptions) -> Value {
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
    let thermal = match verify_passive_thermal_reading(req.get("thermal_reading"), thermal_required, &opts.thermal_config) {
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
            // Slice 98: Even inside --worker-internal, ALWAYS run an independent live background
            // thermal monitor thread so NO execution path can ever skip runtime thermal supervision.
            let monitor_done = Arc::new(AtomicBool::new(false));
            let monitor_stop_k3 = Arc::new(AtomicI32::new(1));
            let mon_done_bg = Arc::clone(&monitor_done);
            let mon_k3_bg = Arc::clone(&monitor_stop_k3);
            let mon_opts = opts.clone();
            let mon_req_reading = req.get("thermal_reading").cloned();
            let monitor_thread = thread::spawn(move || {
                while !mon_done_bg.load(Ordering::Acquire) {
                    if let Some(ref sp) = mon_opts.stop_signal_file {
                        if Path::new(sp).exists() {
                            let _ = mon_k3_bg.compare_exchange(1, 0, Ordering::SeqCst, Ordering::SeqCst);
                            break;
                        }
                    }
                    let check_res = if let Some(ref feed_path) = mon_opts.thermal_feed_file {
                        match read_thermal_feed_file(feed_path) {
                            Ok(sample) => verify_passive_thermal_reading(sample.as_ref(), true, &mon_opts.thermal_config),
                            Err(e) => Err(e),
                        }
                    } else {
                        verify_passive_thermal_reading(mon_req_reading.as_ref(), true, &mon_opts.thermal_config)
                    };
                    if let Err(e) = check_res {
                        let code = if e.k3_verdict() == -1 { -1 } else { 0 };
                        mon_k3_bg.store(code, Ordering::SeqCst);
                        break;
                    }
                    thread::sleep(Duration::from_millis(mon_opts.supervisor_poll_ms));
                }
            });

            let mut results = Vec::with_capacity(vectors.len());
            let mut runtime_thermal_polls: usize = 1; // pre-execution verified sample
            let mut stop_ret: Option<Value> = None;
            for (idx, vec_val) in vectors.iter().enumerate() {
                // Slice 98: Check live inline thermal monitor & cooperative stop before EVERY vector.
                let bg_k3 = monitor_stop_k3.load(Ordering::SeqCst);
                let stop_file_hit = opts
                    .stop_signal_file
                    .as_deref()
                    .map(|p| Path::new(p).exists())
                    .unwrap_or(false);
                if bg_k3 != 1 || stop_file_hit {
                    let code = if bg_k3 == -1 { -1 } else { 0 };
                    results.clear();
                    stop_ret = Some(json!({
                        "ok": false,
                        "k3_verdict": code,
                        "rust_self_verified": true,
                        "rust_self_supervised": false,
                        "worker_thermal_monitor_active": true,
                        "cooperative_stop_scrub_verified": compiled.scrub_readback_verified,
                        "secret_erasure_verified": compiled.scrub_readback_verified,
                        "secret_erasure_mode": "verified_all_exit_scrub",
                        "error": format!("worker thermal monitor stop before vector {} with verified secret erasure", idx),
                        "cranelift_version": CRANELIFT_VERSION,
                        "max_code_bytes": MAX_CODE_BYTES,
                        "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
                    }));
                    break;
                }
                // Slice 96/98: Re-verify authenticated thermal reading before EVERY vector execution.
                if let Some(mid_arr) = mid_readings_opt {
                    let sample_opt = match mid_arr.get(idx) {
                        None | Some(Value::Null) => None,
                        Some(v) => Some(v),
                    };
                    runtime_thermal_polls += 1;
                    if let Err(e) = verify_passive_thermal_reading(sample_opt, true, &opts.thermal_config) {
                        results.clear();
                        stop_ret = Some(fail_k3(
                            e.k3_verdict(),
                            format!("mid-execution thermal stop at vector {}: {}", idx, e.message()),
                        ));
                        break;
                    }
                } else if idx > 0 {
                    runtime_thermal_polls += 1;
                    if let Err(e) = verify_supervisor_thermal_sample(req, opts) {
                        results.clear();
                        stop_ret = Some(fail_k3(
                            e.k3_verdict(),
                            format!("mid-execution thermal freshness stop at vector {}: {}", idx, e.message()),
                        ));
                        break;
                    }
                }
                let fuel = match vec_val.get("fuel").and_then(|x| x.as_i64()) {
                    Some(f) => f,
                    None => {
                        results.clear();
                        stop_ret = Some(fail_k3(-1, "vector missing integer fuel".to_string()));
                        break;
                    }
                };
                let args_arr = match vec_val.get("args").and_then(|x| x.as_array()) {
                    Some(a) => a,
                    None => {
                        results.clear();
                        stop_ret = Some(fail_k3(-1, "vector missing args array".to_string()));
                        break;
                    }
                };
                let mut args = Vec::with_capacity(args_arr.len());
                let mut bad_arg = false;
                for a in args_arr {
                    match a.as_i64().and_then(|x| i32::try_from(x).ok()) {
                        Some(v) => args.push(v),
                        None => {
                            bad_arg = true;
                            break;
                        }
                    }
                }
                if bad_arg {
                    results.clear();
                    stop_ret = Some(fail_k3(-1, "vector arg must be i32".to_string()));
                    break;
                }
                let exec_res = run_native_code_wx(&compiled.code, fuel, &args);
                // Explicitly zero argument buffer after every vector call.
                for slot in args.iter_mut() {
                    *slot = 0;
                }
                match exec_res {
                    Ok(r) => results.push(r.to_json()),
                    Err(e) => {
                        results.clear();
                        stop_ret = Some(fail_k3(-1, e));
                        break;
                    }
                }
                // Re-check live monitor immediately after each bounded W^X vector returns.
                let after_k3 = monitor_stop_k3.load(Ordering::SeqCst);
                if after_k3 != 1 {
                    results.clear();
                    stop_ret = Some(json!({
                        "ok": false,
                        "k3_verdict": after_k3,
                        "rust_self_verified": true,
                        "rust_self_supervised": false,
                        "worker_thermal_monitor_active": true,
                        "cooperative_stop_scrub_verified": compiled.scrub_readback_verified,
                        "secret_erasure_verified": compiled.scrub_readback_verified,
                        "secret_erasure_mode": "verified_all_exit_scrub",
                        "error": format!("worker thermal monitor stop after vector {} with verified secret erasure", idx),
                        "cranelift_version": CRANELIFT_VERSION,
                        "max_code_bytes": MAX_CODE_BYTES,
                        "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
                    }));
                    break;
                }
            }
            monitor_done.store(true, Ordering::Release);
            let _ = monitor_thread.join();
            if let Some(early) = stop_ret {
                return early;
            }
            // Slice 96/98: Mandatory post-execution authenticated thermal re-check before releasing results.
            let post_sample_opt = match req.get("post_thermal_reading") {
                Some(Value::Null) => None,
                Some(v) => Some(v),
                None => req.get("thermal_reading"),
            };
            runtime_thermal_polls += 1;
            let post_thermal = if let Some(ref feed_path) = opts.thermal_feed_file {
                let sample = match read_thermal_feed_file(feed_path) {
                    Ok(s) => s,
                    Err(e) => {
                        results.clear();
                        return fail_k3(e.k3_verdict(), format!("post-execution feed error: {}", e.message()));
                    }
                };
                match verify_passive_thermal_reading(sample.as_ref(), true, &opts.thermal_config) {
                    Ok(t) => t,
                    Err(e) => {
                        results.clear();
                        return fail_k3(
                            e.k3_verdict(),
                            format!("post-execution thermal feed stop (results withheld): {}", e.message()),
                        );
                    }
                }
            } else {
                match verify_passive_thermal_reading(post_sample_opt, true, &opts.thermal_config) {
                    Ok(t) => t,
                    Err(e) => {
                        results.clear();
                        return fail_k3(
                            e.k3_verdict(),
                            format!("post-execution thermal stop (results withheld): {}", e.message()),
                        );
                    }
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
                "rust_self_supervised": false,
                "worker_thermal_monitor_active": true,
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

fn parse_cli_options() -> Result<CliOptions, String> {
    let mut trusted_sensor_pubkey_hex: Option<String> =
        std::env::var("GALERINA_TRUSTED_SENSOR_PUBKEY_HEX")
            .ok()
            .filter(|s| !s.is_empty());
    let mut expected_nonce: Option<String> = None;
    let mut worker_internal = false;
    let mut stop_signal_file: Option<String> = None;
    let mut thermal_feed_file: Option<String> = None;
    let mut supervisor_poll_ms: u64 = 15;
    let mut stop_grace_ms: u64 = 200;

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
            "--worker-internal" => {
                worker_internal = true;
            }
            "--stop-signal-file" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--stop-signal-file requires a path".to_string())?;
                stop_signal_file = Some(val);
            }
            "--thermal-feed-file" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--thermal-feed-file requires a path".to_string())?;
                thermal_feed_file = Some(val);
            }
            "--supervisor-poll-ms" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--supervisor-poll-ms requires an integer".to_string())?;
                let parsed: u64 = val
                    .parse()
                    .map_err(|_| "--supervisor-poll-ms must be a positive integer".to_string())?;
                supervisor_poll_ms = parsed.clamp(5, 500);
            }
            "--stop-grace-ms" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--stop-grace-ms requires an integer".to_string())?;
                let parsed: u64 = val
                    .parse()
                    .map_err(|_| "--stop-grace-ms must be a positive integer".to_string())?;
                stop_grace_ms = parsed.clamp(20, 2000);
            }
            other => {
                return Err(format!("unsupported CLI argument: {}", other));
            }
        }
    }
    Ok(CliOptions {
        thermal_config: TrustedThermalConfig {
            trusted_sensor_pubkey_hex,
            expected_nonce,
        },
        worker_internal,
        stop_signal_file,
        thermal_feed_file,
        supervisor_poll_ms,
        stop_grace_ms,
    })
}

fn read_thermal_feed_file(path: &str) -> Result<Option<Value>, IrError> {
    let content = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(_) => return Ok(None),
    };
    let trimmed = content.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Ok(None);
    }
    let parsed: Value = serde_json::from_str(trimmed)
        .map_err(|_| IrError::Deny("thermal_feed_file contains invalid JSON".to_string()))?;
    if parsed.is_null() {
        return Ok(None);
    }
    Ok(Some(parsed))
}

fn verify_supervisor_thermal_sample(
    req: &Value,
    opts: &CliOptions,
) -> Result<(), IrError> {
    if let Some(ref feed_path) = opts.thermal_feed_file {
        let sample = read_thermal_feed_file(feed_path)?;
        verify_passive_thermal_reading(sample.as_ref(), true, &opts.thermal_config)?;
        Ok(())
    } else {
        verify_passive_thermal_reading(req.get("thermal_reading"), true, &opts.thermal_config)?;
        Ok(())
    }
}

/// Slice 97: Mandatory self-supervising parent process for direct compile_and_run invocations.
/// Spawns an isolated W^X worker child (--worker-internal), actively polls signed thermal
/// safety during execution, prefers cooperative stop with verified secret erasure first,
/// falls back to bounded hard kill (honestly reporting secret_erasure_verified: false),
/// and never releases results from any stopped run.
fn run_self_supervised_compile_and_run(raw_input: &str, req: &Value, opts: &CliOptions) -> Value {
    // 1. Pre-execution authenticated thermal check before spawning any worker child.
    let mut supervisor_polls: usize = 1;
    if let Err(e) = verify_passive_thermal_reading(req.get("thermal_reading"), true, &opts.thermal_config) {
        return fail_k3_supervised(
            e.k3_verdict(),
            format!("supervisor pre-execution thermal stop: {}", e.message()),
            supervisor_polls,
            false,
            false,
            true,
            "not_started_no_secrets_loaded",
        );
    }

    // 2. Prepare per-run cooperative stop signal path (reuse external one if provided).
    let (stop_path, owned_stop_file): (PathBuf, bool) = match opts.stop_signal_file {
        Some(ref p) => (PathBuf::from(p), false),
        None => {
            let ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let fname = format!("galerina-s97-stop-{}-{}.flag", std::process::id(), ts);
            (std::env::temp_dir().join(fname), true)
        }
    };
    let stop_path_str = stop_path.to_string_lossy().to_string();

    let exe = match std::env::current_exe() {
        Ok(p) => p,
        Err(e) => {
            return fail_k3_supervised(
                -1,
                format!("supervisor failed to locate executable: {}", e),
                supervisor_polls,
                false,
                false,
                true,
                "not_started_no_secrets_loaded",
            );
        }
    };

    let mut cmd = Command::new(&exe);
    cmd.arg("--worker-internal")
        .arg("--stop-signal-file")
        .arg(&stop_path_str);
    if let Some(ref pubhex) = opts.thermal_config.trusted_sensor_pubkey_hex {
        cmd.arg("--trusted-sensor-pubkey-hex").arg(pubhex);
    }
    if let Some(ref exp_nonce) = opts.thermal_config.expected_nonce {
        cmd.arg("--expected-thermal-nonce").arg(exp_nonce);
    }
    if let Some(ref feed_path) = opts.thermal_feed_file {
        cmd.arg("--thermal-feed-file").arg(feed_path);
    }
    cmd.arg("--supervisor-poll-ms")
        .arg(opts.supervisor_poll_ms.to_string());
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return fail_k3_supervised(
                -1,
                format!("supervisor failed to spawn isolated worker: {}", e),
                supervisor_polls,
                false,
                false,
                true,
                "not_started_no_secrets_loaded",
            );
        }
    };
    let worker_pid = child.id();

    if let Some(mut child_stdin) = child.stdin.take() {
        if let Err(e) = child_stdin.write_all(raw_input.as_bytes()) {
            let _ = child.kill();
            let _ = child.wait();
            if owned_stop_file {
                let _ = fs::remove_file(&stop_path);
            }
            return fail_k3_supervised(
                -1,
                format!("supervisor failed to write worker stdin: {}", e),
                supervisor_polls,
                false,
                true,
                false,
                "forced_kill_os_reclaim_unverified",
            );
        }
    }

    // Drain child stdout on a helper thread so the pipe never deadlocks during supervision.
    let child_stdout = child.stdout.take();
    let stdout_handle = thread::spawn(move || -> Vec<u8> {
        let mut out = Vec::new();
        if let Some(mut reader) = child_stdout {
            let _ = reader.read_to_end(&mut out);
        }
        out
    });

    // 3. Active supervision loop while the isolated W^X worker child is executing.
    let mut stop_triggered = false;
    let mut stop_k3: i32 = 0;
    let mut stop_reason = String::new();
    let mut stop_started_at: Option<Instant> = None;
    let mut hard_kill_fallback_used = false;
    let overall_start = Instant::now();

    loop {
        match child.try_wait() {
            Ok(Some(_status)) => break,
            Ok(None) => {}
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = stdout_handle.join();
                if owned_stop_file {
                    let _ = fs::remove_file(&stop_path);
                }
                return fail_k3_supervised(
                    -1,
                    format!("supervisor wait error: {}", e),
                    supervisor_polls,
                    false,
                    true,
                    false,
                    "forced_kill_os_reclaim_unverified",
                );
            }
        }

        if !stop_triggered {
            supervisor_polls += 1;
            if let Err(e) = verify_supervisor_thermal_sample(req, opts) {
                stop_triggered = true;
                stop_k3 = e.k3_verdict();
                stop_reason = format!("supervisor mid-execution thermal stop: {}", e.message());
                stop_started_at = Some(Instant::now());
                let _ = fs::write(&stop_path, b"STOP\n");
            } else if !owned_stop_file && stop_path.exists() {
                // External JS supervisor requested cooperative stop.
                stop_triggered = true;
                stop_k3 = 0;
                stop_reason = "external supervisor cooperative stop requested".to_string();
                stop_started_at = Some(Instant::now());
            } else if overall_start.elapsed() > Duration::from_secs(28) {
                stop_triggered = true;
                stop_k3 = 0;
                stop_reason = "supervisor execution timeout".to_string();
                stop_started_at = Some(Instant::now());
                let _ = fs::write(&stop_path, b"STOP\n");
            }
        } else if let Some(t0) = stop_started_at {
            if t0.elapsed() >= Duration::from_millis(opts.stop_grace_ms) {
                hard_kill_fallback_used = true;
                let _ = child.kill();
                let _ = child.wait();
                break;
            }
        }

        thread::sleep(Duration::from_millis(opts.supervisor_poll_ms));
    }

    let raw_worker_out = stdout_handle.join().unwrap_or_default();
    if owned_stop_file {
        let _ = fs::remove_file(&stop_path);
    }

    // 4. If a thermal or external stop occurred, NEVER release results; report erasure honestly!
    if stop_triggered {
        let coop_scrub_ok = !hard_kill_fallback_used
            && serde_json::from_slice::<Value>(&raw_worker_out)
                .ok()
                .and_then(|v| v.get("cooperative_stop_scrub_verified").and_then(|b| b.as_bool()))
                .unwrap_or(false);
        let (erasure_verified, erasure_mode) = if hard_kill_fallback_used {
            (false, "forced_kill_os_reclaim_unverified")
        } else if coop_scrub_ok {
            (true, "verified_all_exit_scrub")
        } else {
            (false, "worker_exited_without_scrub_receipt")
        };
        return fail_k3_supervised(
            stop_k3,
            stop_reason,
            supervisor_polls,
            !hard_kill_fallback_used,
            hard_kill_fallback_used,
            erasure_verified,
            erasure_mode,
        );
    }

    // 5. Parse worker output and run mandatory post-execution thermal check before releasing results.
    let mut worker_resp: Value = match serde_json::from_slice(&raw_worker_out) {
        Ok(v) => v,
        Err(e) => {
            return fail_k3_supervised(
                -1,
                format!("supervisor failed to parse worker JSON: {}", e),
                supervisor_polls,
                false,
                false,
                false,
                "worker_exited_without_scrub_receipt",
            );
        }
    };

    if worker_resp.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        if let Some(obj) = worker_resp.as_object_mut() {
            obj.insert("rust_self_supervised".to_string(), json!(true));
            obj.insert("supervisor_polls".to_string(), json!(supervisor_polls));
            obj.insert("cooperative_stop_used".to_string(), json!(false));
            obj.insert("hard_kill_fallback_used".to_string(), json!(false));
        }
        return worker_resp;
    }

    supervisor_polls += 1;
    if let Err(e) = verify_supervisor_thermal_sample(req, opts) {
        // Post-execution thermal stop: worker already completed all-exit scrub before returning,
        // but we strictly withhold all results!
        let scrub_ok = worker_resp
            .get("scrub_readback_verified")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        return fail_k3_supervised(
            e.k3_verdict(),
            format!("supervisor post-execution thermal stop (results withheld): {}", e.message()),
            supervisor_polls,
            false,
            false,
            scrub_ok,
            if scrub_ok {
                "verified_all_exit_scrub"
            } else {
                "worker_exited_without_scrub_receipt"
            },
        );
    }

    if let Some(obj) = worker_resp.as_object_mut() {
        let scrub_ok = obj
            .get("scrub_readback_verified")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        obj.insert("rust_self_supervised".to_string(), json!(true));
        obj.insert("supervisor_pid".to_string(), json!(std::process::id()));
        obj.insert("worker_pid".to_string(), json!(worker_pid));
        obj.insert("supervisor_polls".to_string(), json!(supervisor_polls));
        obj.insert("cooperative_stop_used".to_string(), json!(false));
        obj.insert("hard_kill_fallback_used".to_string(), json!(false));
        obj.insert("secret_erasure_verified".to_string(), json!(scrub_ok));
        obj.insert(
            "secret_erasure_mode".to_string(),
            json!(if scrub_ok {
                "verified_all_exit_scrub"
            } else {
                "worker_exited_without_scrub_receipt"
            }),
        );
    }
    worker_resp
}

fn main() {
    // Slice 104: unified shared-owner CapPtr/SecretBuf native session mode with runtime thermal supervision
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    if raw_args.iter().any(|a| a == "--cap-mem-session") {
        let allow_test_overrides = std::env::var("GALERINA_ALLOW_UNSAFE_TEST_HELPERS")
            .ok()
            .as_deref()
            == Some("1");
        let mut cli_sensor_pubkey_hex: Option<String> = None;
        let mut thermal_feed_file: Option<String> = None;
        let mut stop_signal_file: Option<String> = None;
        let mut supervisor_poll_ms: u64 = 25;
        let mut i = 0usize;
        while i < raw_args.len() {
            match raw_args[i].as_str() {
                "--cap-mem-session" => {
                    i += 1;
                }
                "--trusted-authority-pubkey-hex" => {
                    println!(
                        "{}",
                        fail_k3(
                            -1,
                            "CLI_AUTHORITY_KEY_OVERRIDE_FORBIDDEN: shared MemoryOwner holds the out-of-band authority key".to_string()
                        )
                    );
                    std::process::exit(1);
                }
                "--trusted-sensor-pubkey-hex" => {
                    if !allow_test_overrides {
                        println!(
                            "{}",
                            fail_k3(
                                -1,
                                "CLI_SENSOR_KEY_OVERRIDE_FORBIDDEN: use out-of-band GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX".to_string()
                            )
                        );
                        std::process::exit(1);
                    }
                    if i + 1 < raw_args.len() {
                        cli_sensor_pubkey_hex = Some(raw_args[i + 1].clone());
                        i += 2;
                    } else {
                        println!("{}", fail_k3(-1, "--trusted-sensor-pubkey-hex requires a value".to_string()));
                        std::process::exit(1);
                    }
                }
                "--thermal-feed-file" => {
                    if i + 1 < raw_args.len() {
                        thermal_feed_file = Some(raw_args[i + 1].clone());
                        i += 2;
                    } else {
                        println!("{}", fail_k3(-1, "--thermal-feed-file requires a path".to_string()));
                        std::process::exit(1);
                    }
                }
                "--stop-signal-file" => {
                    if i + 1 < raw_args.len() {
                        stop_signal_file = Some(raw_args[i + 1].clone());
                        i += 2;
                    } else {
                        println!("{}", fail_k3(-1, "--stop-signal-file requires a path".to_string()));
                        std::process::exit(1);
                    }
                }
                "--supervisor-poll-ms" => {
                    if i + 1 < raw_args.len() {
                        match raw_args[i + 1].parse::<u64>() {
                            Ok(ms) if ms >= 5 => {
                                supervisor_poll_ms = ms;
                                i += 2;
                            }
                            _ => {
                                println!("{}", fail_k3(-1, "--supervisor-poll-ms must be an integer >= 5".to_string()));
                                std::process::exit(1);
                            }
                        }
                    } else {
                        println!("{}", fail_k3(-1, "--supervisor-poll-ms requires an integer".to_string()));
                        std::process::exit(1);
                    }
                }
                other => {
                    println!("{}", fail_k3(-1, format!("UNKNOWN_CAP_MEM_CLI_ARG: {}", other)));
                    std::process::exit(1);
                }
            }
        }
        // Out-of-band env key takes precedence; CLI override is isolated to GALERINA_ALLOW_UNSAFE_TEST_HELPERS=1
        let env_sensor_pubkey_hex = std::env::var("GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let thermal_cfg = TrustedThermalConfig {
            trusted_sensor_pubkey_hex: env_sensor_pubkey_hex.or(cli_sensor_pubkey_hex),
            expected_nonce: None,
        };
        let sup_opts = mem_hostcall::CapMemThermalSupervisorOpts {
            thermal_feed_file,
            stop_signal_file,
            supervisor_poll_ms,
        };
        let code = mem_hostcall::run_cap_mem_session_cli(&thermal_cfg, &sup_opts);
        std::process::exit(code);
    }

    let opts = match parse_cli_options() {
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

    let mode = req.get("mode").and_then(|v| v.as_str()).unwrap_or("");
    let resp = if mode == "compile_and_run" && opts.worker_internal && opts.stop_signal_file.is_none() {
        fail_k3(
            -1,
            "--worker-internal requires supervisor --stop-signal-file (cannot bypass runtime supervision)".to_string(),
        )
    } else if mode == "compile_and_run" && !opts.worker_internal {
        run_self_supervised_compile_and_run(&input, &req, &opts)
    } else {
        run_request(&req, &opts)
    };
    let ok = resp.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
    println!("{}", resp);
    if !ok {
        std::process::exit(1);
    }
}
