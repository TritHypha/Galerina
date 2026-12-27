#![deny(unsafe_code)]

mod codegen;
mod ir;
mod trampoline;

use crate::codegen::{compile_flow_cranelift, CRANELIFT_VERSION};
use crate::ir::{parse_module, validate_module};
use crate::trampoline::{run_native_code_wx, MAX_CODE_BYTES, MAX_STACK_LIMIT_BYTES};
use serde_json::{json, Value};
use std::io::{self, Read};

fn fail(msg: String) -> Value {
    json!({
        "ok": false,
        "error": msg,
        "cranelift_version": CRANELIFT_VERSION,
        "max_code_bytes": MAX_CODE_BYTES,
        "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
    })
}

fn run_request(req: &Value) -> Value {
    let mode = match req.get("mode").and_then(|v| v.as_str()) {
        Some(m) => m,
        None => return fail("missing mode".to_string()),
    };
    let flow_name = match req.get("flow_name").and_then(|v| v.as_str()) {
        Some(f) if !f.is_empty() => f,
        _ => return fail("missing flow_name".to_string()),
    };
    let target_triple = req.get("target_triple").and_then(|v| v.as_str());
    let opt_level = req
        .get("opt_level")
        .and_then(|v| v.as_str())
        .unwrap_or("speed");
    let module_val = match req.get("module") {
        Some(m) => m,
        None => return fail("missing module".to_string()),
    };
    let module = match parse_module(module_val) {
        Ok(m) => m,
        Err(e) => return fail(e),
    };
    let flow_index = match validate_module(&module) {
        Ok(idx) => idx,
        Err(e) => return fail(e),
    };
    let compiled = match compile_flow_cranelift(
        &module,
        &flow_index,
        flow_name,
        target_triple,
        opt_level,
    ) {
        Ok(c) => c,
        Err(e) => return fail(e),
    };

    match mode {
        "compile" => json!({
            "ok": true,
            "cranelift_version": CRANELIFT_VERSION,
            "target_triple": compiled.target_triple,
            "call_conv": compiled.call_conv,
            "opt_level": compiled.opt_level,
            "code_size_bytes": compiled.code.len(),
            "code_sha256": compiled.code_sha256,
            "obj_size_bytes": compiled.obj_bytes.len(),
            "obj_sha256": compiled.obj_sha256,
            "max_code_bytes": MAX_CODE_BYTES,
            "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
        }),
        "compile_and_run" => {
            let vectors = match req.get("vectors").and_then(|v| v.as_array()) {
                Some(v) => v,
                None => return fail("missing vectors array".to_string()),
            };
            let mut results = Vec::with_capacity(vectors.len());
            for vec_val in vectors {
                let fuel = match vec_val.get("fuel").and_then(|x| x.as_i64()) {
                    Some(f) => f,
                    None => return fail("vector missing integer fuel".to_string()),
                };
                let args_arr = match vec_val.get("args").and_then(|x| x.as_array()) {
                    Some(a) => a,
                    None => return fail("vector missing args array".to_string()),
                };
                let mut args = Vec::with_capacity(args_arr.len());
                for a in args_arr {
                    let n = match a.as_i64().and_then(|x| i32::try_from(x).ok()) {
                        Some(v) => v,
                        None => return fail("vector arg must be i32".to_string()),
                    };
                    args.push(n);
                }
                match run_native_code_wx(&compiled.code, fuel, &args) {
                    Ok(r) => results.push(r.to_json()),
                    Err(e) => return fail(e),
                }
            }
            json!({
                "ok": true,
                "cranelift_version": CRANELIFT_VERSION,
                "target_triple": compiled.target_triple,
                "call_conv": compiled.call_conv,
                "opt_level": compiled.opt_level,
                "code_size_bytes": compiled.code.len(),
                "code_sha256": compiled.code_sha256,
                "obj_size_bytes": compiled.obj_bytes.len(),
                "obj_sha256": compiled.obj_sha256,
                "max_code_bytes": MAX_CODE_BYTES,
                "max_stack_limit_bytes": MAX_STACK_LIMIT_BYTES,
                "results": results,
            })
        }
        other => fail(format!("unsupported mode: {}", other)),
    }
}

fn main() {
    let mut input = String::new();
    if let Err(e) = io::stdin().read_to_string(&mut input) {
        println!("{}", fail(format!("stdin read error: {}", e)));
        std::process::exit(1);
    }
    let req: Value = match serde_json::from_str(&input) {
        Ok(r) => r,
        Err(e) => {
            println!("{}", fail(format!("json parse error: {}", e)));
            std::process::exit(1);
        }
    };
    let resp = run_request(&req);
    let ok = resp.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
    println!("{}", resp);
    if !ok {
        std::process::exit(1);
    }
}
