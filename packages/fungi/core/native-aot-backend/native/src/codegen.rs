#![forbid(unsafe_code)]

use crate::ir::{BinOpKind, NativeExpr, NativeFlow, NativeModule, NativeStmt, MAX_FUEL};
use crate::trampoline::{K3_TAG_ALLOW, K3_TAG_DENY, K3_TAG_UNKNOWN};
use cranelift_codegen::ir::condcodes::IntCC;
use cranelift_codegen::ir::{types, AbiParam, Block, InstBuilder, Signature, Value};
use cranelift_codegen::isa::CallConv;
use cranelift_codegen::settings::{self, Configurable};
use cranelift_codegen::Context;
use cranelift_frontend::{FunctionBuilder, FunctionBuilderContext, Variable};
use object::write::{Object, Symbol, SymbolSection};
use object::{Architecture, BinaryFormat, Endianness, SymbolFlags, SymbolKind, SymbolScope};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use target_lexicon::Triple;

pub const CRANELIFT_VERSION: &str = "0.134.4";

#[derive(Debug, Clone)]
pub struct CompiledNativeFlow {
    pub target_triple: String,
    pub call_conv: String,
    pub opt_level: String,
    pub code: Vec<u8>,
    pub code_sha256: String,
    pub obj_bytes: Vec<u8>,
    pub obj_sha256: String,
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{:02x}", b));
    }
    out
}

fn resolve_target(target_triple_opt: Option<&str>) -> Result<(Triple, CallConv, &'static str, BinaryFormat), String> {
    let triple_str = match target_triple_opt {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => Triple::host().to_string(),
    };
    match triple_str.as_str() {
        "x86_64-pc-windows-msvc" => {
            let t: Triple = triple_str.parse().map_err(|e| format!("bad triple: {:?}", e))?;
            Ok((t, CallConv::WindowsFastcall, "windows_fastcall", BinaryFormat::Coff))
        }
        "x86_64-unknown-linux-gnu" => {
            let t: Triple = triple_str.parse().map_err(|e| format!("bad triple: {:?}", e))?;
            Ok((t, CallConv::SystemV, "system_v", BinaryFormat::Elf))
        }
        other => Err(format!("unsupported target triple for Slice 89: {}", other)),
    }
}

pub fn compile_flow_cranelift(
    module: &NativeModule,
    flow_index: &BTreeMap<String, usize>,
    flow_name: &str,
    target_triple_opt: Option<&str>,
    opt_level: &str,
) -> Result<CompiledNativeFlow, String> {
    let Some(&idx) = flow_index.get(flow_name) else {
        return Err(format!("flow not found: {}", flow_name));
    };
    let entry_flow = &module.flows[idx];

    let (triple, call_conv, call_conv_name, bin_format) = resolve_target(target_triple_opt)?;

    let mut flag_builder = settings::builder();
    let opt_str = match opt_level {
        "none" => "none",
        "speed" => "speed",
        "speed_and_size" => "speed_and_size",
        other => return Err(format!("unsupported opt_level: {}", other)),
    };
    flag_builder
        .set("opt_level", opt_str)
        .map_err(|e| format!("set opt_level: {}", e))?;
    flag_builder
        .set("enable_probestack", "true")
        .map_err(|e| format!("set enable_probestack: {}", e))?;
    flag_builder
        .set("probestack_strategy", "inline")
        .map_err(|e| format!("set probestack_strategy: {}", e))?;
    flag_builder
        .set("enable_nan_canonicalization", "true")
        .map_err(|e| format!("set enable_nan_canonicalization: {}", e))?;

    let flags = settings::Flags::new(flag_builder);
    let isa = cranelift_codegen::isa::lookup(triple.clone())
        .map_err(|e| format!("isa lookup failed: {}", e))?
        .finish(flags)
        .map_err(|e| format!("isa finish failed: {}", e))?;

    // Pure scalar register ABI: (fuel_i64, a0_i64, a1_i64, a2_i64, a3_i64) -> packed_i64
    // ZERO writable raw pointers exposed to generated code.
    let mut sig = Signature::new(call_conv);
    for _ in 0..5 {
        sig.params.push(AbiParam::new(types::I64));
    }
    sig.returns.push(AbiParam::new(types::I64));

    let mut ctx = Context::new();
    ctx.func.signature = sig;

    let mut fb_ctx = FunctionBuilderContext::new();
    {
        let mut builder = FunctionBuilder::new(&mut ctx.func, &mut fb_ctx);
        let entry_block = builder.create_block();
        builder.append_block_params_for_function_params(entry_block);
        builder.switch_to_block(entry_block);
        builder.seal_block(entry_block);

        let fuel_var = builder.declare_var(types::I64);
        let params: Vec<Value> = builder.block_params(entry_block).to_vec();
        let fuel_param = params[0];
        builder.def_var(fuel_var, fuel_param);

        // Shared exit blocks for clean K3 0 (fuel exhausted) and K3 -1 (DENY / overflow / bad fuel).
        let fuel_exhausted_block = builder.create_block();
        let deny_block = builder.create_block();

        // Validate fuel_param >= 0 && fuel_param <= MAX_FUEL
        let fuel_nonneg = builder.ins().icmp_imm_s(IntCC::SignedGreaterThanOrEqual, fuel_param, 0);
        let fuel_in_max = builder.ins().icmp_imm_s(IntCC::SignedLessThanOrEqual, fuel_param, MAX_FUEL);
        let fuel_ok = builder.ins().band(fuel_nonneg, fuel_in_max);

        let body_start = builder.create_block();
        builder.ins().brif(fuel_ok, body_start, &[], deny_block, &[]);
        builder.switch_to_block(body_start);
        builder.seal_block(body_start);

        let mut env: BTreeMap<String, Variable> = BTreeMap::new();
        for (i, pname) in entry_flow.params.iter().enumerate() {
            let v = builder.declare_var(types::I32);
            let narrowed = builder.ins().ireduce(types::I32, params[i + 1]);
            builder.def_var(v, narrowed);
            env.insert(pname.clone(), v);
        }

        let mut lowerer = Lowerer {
            module,
            flow_index,
            fuel_var,
            fuel_exhausted_block,
            deny_block,
        };
        lowerer.lower_top_block(&mut builder, &entry_flow.body, &mut env)?;

        // Materialize fuel_exhausted_block: pack(K3_TAG_UNKNOWN=0, 0, remaining_fuel)
        builder.switch_to_block(fuel_exhausted_block);
        builder.seal_block(fuel_exhausted_block);
        let rem_u = builder.use_var(fuel_var);
        let zero_i32 = builder.ins().iconst(types::I32, 0);
        let packed_u = pack_k3(&mut builder, K3_TAG_UNKNOWN, zero_i32, rem_u);
        builder.ins().return_(&[packed_u]);

        // Materialize deny_block: pack(K3_TAG_DENY=3, 0, clamped_fuel)
        builder.switch_to_block(deny_block);
        builder.seal_block(deny_block);
        let rem_d = builder.use_var(fuel_var);
        let zero_i64 = builder.ins().iconst(types::I64, 0);
        let is_neg = builder.ins().icmp_imm_s(IntCC::SignedLessThan, rem_d, 0);
        let rem_clamped = builder.ins().select(is_neg, zero_i64, rem_d);
        let zero_i32_d = builder.ins().iconst(types::I32, 0);
        let packed_d = pack_k3(&mut builder, K3_TAG_DENY, zero_i32_d, rem_clamped);
        builder.ins().return_(&[packed_d]);

        builder.finalize(isa.frontend_config());
    }

    let compiled = ctx
        .compile(&*isa, &mut Default::default())
        .map_err(|e| format!("cranelift compile error: {:?}", e))?;
    let code = compiled.code_buffer().to_vec();
    let code_sha256 = sha256_hex(&code);

    // Emit deterministic object file (COFF/ELF) with zero timestamps/randomness.
    let mut obj = Object::new(bin_format, Architecture::X86_64, Endianness::Little);
    let text_sec = obj.section_id(object::write::StandardSection::Text);
    let sym_name = format!("fungi_native_{}", flow_name);
    let sym_id = obj.add_symbol(Symbol {
        name: sym_name.into_bytes(),
        value: 0,
        size: code.len() as u64,
        kind: SymbolKind::Text,
        scope: SymbolScope::Linkage,
        weak: false,
        section: SymbolSection::Section(text_sec),
        flags: SymbolFlags::None,
    });
    obj.add_symbol_data(sym_id, text_sec, &code, 16);
    let obj_bytes = obj
        .write()
        .map_err(|e| format!("object emit failed: {}", e))?;
    let obj_sha256 = sha256_hex(&obj_bytes);

    Ok(CompiledNativeFlow {
        target_triple: triple.to_string(),
        call_conv: call_conv_name.to_string(),
        opt_level: opt_str.to_string(),
        code,
        code_sha256,
        obj_bytes,
        obj_sha256,
    })
}

fn pack_k3(builder: &mut FunctionBuilder<'_>, tag: u64, val_i32: Value, fuel_i64: Value) -> Value {
    let val_u64 = builder.ins().uextend(types::I64, val_i32);
    let tag_shifted = builder.ins().iconst(types::I64, (tag << 32) as i64);
    let fuel_masked = builder.ins().band_imm_s(fuel_i64, MAX_FUEL);
    let fuel_shifted = builder.ins().ishl_imm_s(fuel_masked, 34);
    let lo = builder.ins().bor(val_u64, tag_shifted);
    builder.ins().bor(lo, fuel_shifted)
}

struct Lowerer<'a> {
    module: &'a NativeModule,
    flow_index: &'a BTreeMap<String, usize>,
    fuel_var: Variable,
    fuel_exhausted_block: Block,
    deny_block: Block,
}

impl<'a> Lowerer<'a> {
    fn charge_fuel(&self, builder: &mut FunctionBuilder<'_>, cost: i64) {
        let rem = builder.use_var(self.fuel_var);
        let enough = builder
            .ins()
            .icmp_imm_s(IntCC::SignedGreaterThanOrEqual, rem, cost);
        let cont = builder.create_block();
        builder
            .ins()
            .brif(enough, cont, &[], self.fuel_exhausted_block, &[]);
        builder.switch_to_block(cont);
        builder.seal_block(cont);
        let next_rem = builder.ins().iadd_imm_s(rem, -cost);
        builder.def_var(self.fuel_var, next_rem);
    }

    fn lower_top_block(
        &mut self,
        builder: &mut FunctionBuilder<'_>,
        stmts: &[NativeStmt],
        env: &mut BTreeMap<String, Variable>,
    ) -> Result<(), String> {
        for stmt in stmts {
            match stmt {
                NativeStmt::Let { name, expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env)?;
                    let var = if let Some(&existing) = env.get(name) {
                        existing
                    } else {
                        let v = builder.declare_var(types::I32);
                        env.insert(name.clone(), v);
                        v
                    };
                    builder.def_var(var, val);
                }
                NativeStmt::Return { expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env)?;
                    let rem = builder.use_var(self.fuel_var);
                    let packed = pack_k3(builder, K3_TAG_ALLOW, val, rem);
                    builder.ins().return_(&[packed]);
                    return Ok(());
                }
                NativeStmt::If {
                    cond,
                    then_body,
                    else_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let cond_val = self.lower_expr(builder, cond, env)?;
                    let is_nz = builder.ins().icmp_imm_s(IntCC::NotEqual, cond_val, 0);
                    let then_block = builder.create_block();
                    let else_block = builder.create_block();
                    builder
                        .ins()
                        .brif(is_nz, then_block, &[], else_block, &[]);

                    builder.switch_to_block(then_block);
                    builder.seal_block(then_block);
                    let mut then_env = env.clone();
                    self.lower_top_block(builder, then_body, &mut then_env)?;

                    builder.switch_to_block(else_block);
                    builder.seal_block(else_block);
                    let mut else_env = env.clone();
                    self.lower_top_block(builder, else_body, &mut else_env)?;
                    return Ok(());
                }
                NativeStmt::Match {
                    scrutinee,
                    arms,
                    default_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let scr_val = self.lower_expr(builder, scrutinee, env)?;
                    for arm in arms {
                        let eq = builder
                            .ins()
                            .icmp_imm_s(IntCC::Equal, scr_val, arm.value as i64);
                        let arm_block = builder.create_block();
                        let next_block = builder.create_block();
                        builder
                            .ins()
                            .brif(eq, arm_block, &[], next_block, &[]);

                        builder.switch_to_block(arm_block);
                        builder.seal_block(arm_block);
                        let mut arm_env = env.clone();
                        self.lower_top_block(builder, &arm.body, &mut arm_env)?;

                        builder.switch_to_block(next_block);
                        builder.seal_block(next_block);
                    }
                    let mut def_env = env.clone();
                    self.lower_top_block(builder, default_body, &mut def_env)?;
                    return Ok(());
                }
            }
        }
        Err("block ended without explicit exit".to_string())
    }

    fn lower_inline_block(
        &mut self,
        builder: &mut FunctionBuilder<'_>,
        stmts: &[NativeStmt],
        env: &mut BTreeMap<String, Variable>,
        merge_block: Block,
    ) -> Result<(), String> {
        for stmt in stmts {
            match stmt {
                NativeStmt::Let { name, expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env)?;
                    let var = if let Some(&existing) = env.get(name) {
                        existing
                    } else {
                        let v = builder.declare_var(types::I32);
                        env.insert(name.clone(), v);
                        v
                    };
                    builder.def_var(var, val);
                }
                NativeStmt::Return { expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env)?;
                    builder.ins().jump(merge_block, &[val.into()]);
                    return Ok(());
                }
                NativeStmt::If {
                    cond,
                    then_body,
                    else_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let cond_val = self.lower_expr(builder, cond, env)?;
                    let is_nz = builder.ins().icmp_imm_s(IntCC::NotEqual, cond_val, 0);
                    let then_block = builder.create_block();
                    let else_block = builder.create_block();
                    builder
                        .ins()
                        .brif(is_nz, then_block, &[], else_block, &[]);

                    builder.switch_to_block(then_block);
                    builder.seal_block(then_block);
                    let mut then_env = env.clone();
                    self.lower_inline_block(builder, then_body, &mut then_env, merge_block)?;

                    builder.switch_to_block(else_block);
                    builder.seal_block(else_block);
                    let mut else_env = env.clone();
                    self.lower_inline_block(builder, else_body, &mut else_env, merge_block)?;
                    return Ok(());
                }
                NativeStmt::Match {
                    scrutinee,
                    arms,
                    default_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let scr_val = self.lower_expr(builder, scrutinee, env)?;
                    for arm in arms {
                        let eq = builder
                            .ins()
                            .icmp_imm_s(IntCC::Equal, scr_val, arm.value as i64);
                        let arm_block = builder.create_block();
                        let next_block = builder.create_block();
                        builder
                            .ins()
                            .brif(eq, arm_block, &[], next_block, &[]);

                        builder.switch_to_block(arm_block);
                        builder.seal_block(arm_block);
                        let mut arm_env = env.clone();
                        self.lower_inline_block(builder, &arm.body, &mut arm_env, merge_block)?;

                        builder.switch_to_block(next_block);
                        builder.seal_block(next_block);
                    }
                    let mut def_env = env.clone();
                    self.lower_inline_block(builder, default_body, &mut def_env, merge_block)?;
                    return Ok(());
                }
            }
        }
        Err("inline block ended without explicit exit".to_string())
    }

    fn lower_expr(
        &mut self,
        builder: &mut FunctionBuilder<'_>,
        expr: &NativeExpr,
        env: &BTreeMap<String, Variable>,
    ) -> Result<Value, String> {
        match expr {
            NativeExpr::IntLit { value } => Ok(builder.ins().iconst(types::I32, *value as i64)),
            NativeExpr::Var { name } => {
                let &var = env
                    .get(name)
                    .ok_or_else(|| format!("undefined variable: {}", name))?;
                Ok(builder.use_var(var))
            }
            NativeExpr::UnaryNeg { operand } => {
                self.charge_fuel(builder, 1);
                let v = self.lower_expr(builder, operand, env)?;
                let zero = builder.ins().iconst(types::I32, 0);
                let (res, ovf) = builder.ins().ssub_overflow(zero, v);
                let cont = builder.create_block();
                builder.ins().brif(ovf, self.deny_block, &[], cont, &[]);
                builder.switch_to_block(cont);
                builder.seal_block(cont);
                Ok(res)
            }
            NativeExpr::BinOp { op, left, right } => {
                self.charge_fuel(builder, 1);
                let l = self.lower_expr(builder, left, env)?;
                let r = self.lower_expr(builder, right, env)?;
                match op {
                    BinOpKind::Add => {
                        let (res, ovf) = builder.ins().sadd_overflow(l, r);
                        let cont = builder.create_block();
                        builder.ins().brif(ovf, self.deny_block, &[], cont, &[]);
                        builder.switch_to_block(cont);
                        builder.seal_block(cont);
                        Ok(res)
                    }
                    BinOpKind::Sub => {
                        let (res, ovf) = builder.ins().ssub_overflow(l, r);
                        let cont = builder.create_block();
                        builder.ins().brif(ovf, self.deny_block, &[], cont, &[]);
                        builder.switch_to_block(cont);
                        builder.seal_block(cont);
                        Ok(res)
                    }
                    BinOpKind::Mul => {
                        let (res, ovf) = builder.ins().smul_overflow(l, r);
                        let cont = builder.create_block();
                        builder.ins().brif(ovf, self.deny_block, &[], cont, &[]);
                        builder.switch_to_block(cont);
                        builder.seal_block(cont);
                        Ok(res)
                    }
                    BinOpKind::Eq => {
                        let c = builder.ins().icmp(IntCC::Equal, l, r);
                        Ok(builder.ins().uextend(types::I32, c))
                    }
                    BinOpKind::Ne => {
                        let c = builder.ins().icmp(IntCC::NotEqual, l, r);
                        Ok(builder.ins().uextend(types::I32, c))
                    }
                    BinOpKind::Lt => {
                        let c = builder.ins().icmp(IntCC::SignedLessThan, l, r);
                        Ok(builder.ins().uextend(types::I32, c))
                    }
                    BinOpKind::Le => {
                        let c = builder.ins().icmp(IntCC::SignedLessThanOrEqual, l, r);
                        Ok(builder.ins().uextend(types::I32, c))
                    }
                    BinOpKind::Gt => {
                        let c = builder.ins().icmp(IntCC::SignedGreaterThan, l, r);
                        Ok(builder.ins().uextend(types::I32, c))
                    }
                    BinOpKind::Ge => {
                        let c = builder.ins().icmp(IntCC::SignedGreaterThanOrEqual, l, r);
                        Ok(builder.ins().uextend(types::I32, c))
                    }
                    BinOpKind::BitAnd => Ok(builder.ins().band(l, r)),
                    BinOpKind::BitOr => Ok(builder.ins().bor(l, r)),
                    BinOpKind::BitXor => Ok(builder.ins().bxor(l, r)),
                }
            }
            NativeExpr::Call { target, args } => {
                self.charge_fuel(builder, 1);
                let &idx = self
                    .flow_index
                    .get(target)
                    .ok_or_else(|| format!("unknown callee: {}", target))?;
                let callee: &NativeFlow = &self.module.flows[idx];
                let mut arg_vals = Vec::with_capacity(args.len());
                for a in args {
                    arg_vals.push(self.lower_expr(builder, a, env)?);
                }
                let mut callee_env: BTreeMap<String, Variable> = BTreeMap::new();
                for (pname, aval) in callee.params.iter().zip(arg_vals.into_iter()) {
                    let v = builder.declare_var(types::I32);
                    builder.def_var(v, aval);
                    callee_env.insert(pname.clone(), v);
                }
                let merge_block = builder.create_block();
                builder.append_block_param(merge_block, types::I32);
                self.lower_inline_block(builder, &callee.body, &mut callee_env, merge_block)?;
                builder.switch_to_block(merge_block);
                builder.seal_block(merge_block);
                Ok(builder.block_params(merge_block)[0])
            }
        }
    }
}
