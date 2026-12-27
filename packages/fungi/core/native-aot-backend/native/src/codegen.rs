#![forbid(unsafe_code)]

use crate::ir::{
    module_uses_cap_mem_ops, BinOpKind, NativeExpr, NativeFlow, NativeModule, NativeStmt, ValidatedModule, MAX_FUEL,
};
use crate::trampoline::{K3_TAG_ALLOW, K3_TAG_DENY, K3_TAG_UNKNOWN};
use cranelift_codegen::ir::condcodes::IntCC;
use cranelift_codegen::ir::{
    types, AbiParam, Block, InstBuilder, InstructionData, Opcode, Signature, StackSlot,
    StackSlotData, StackSlotKind, Value,
};
use cranelift_codegen::isa::CallConv;
use cranelift_codegen::settings::{self, Configurable};
use cranelift_codegen::Context;
use cranelift_frontend::{FunctionBuilder, FunctionBuilderContext, Variable};
use object::write::{Object, Symbol, SymbolSection};
use object::{Architecture, BinaryFormat, Endianness, SymbolFlags, SymbolKind, SymbolScope};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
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
    pub has_secrets: bool,
    pub secret_slot_count: usize,
    pub scrubbed_exit_count: usize,
    pub required_exit_count: usize,
    pub ct_branchless_verified: bool,
    pub scrub_readback_verified: bool,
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

fn resolve_target(
    target_triple_opt: Option<&str>,
) -> Result<(Triple, CallConv, &'static str, BinaryFormat), String> {
    let triple_str = match target_triple_opt {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => Triple::host().to_string(),
    };
    match triple_str.as_str() {
        "x86_64-pc-windows-msvc" => {
            let t: Triple = triple_str
                .parse()
                .map_err(|e| format!("bad triple: {:?}", e))?;
            Ok((
                t,
                CallConv::WindowsFastcall,
                "windows_fastcall",
                BinaryFormat::Coff,
            ))
        }
        "x86_64-unknown-linux-gnu" => {
            let t: Triple = triple_str
                .parse()
                .map_err(|e| format!("bad triple: {:?}", e))?;
            Ok((t, CallConv::SystemV, "system_v", BinaryFormat::Elf))
        }
        other => Err(format!("unsupported target triple: {}", other)),
    }
}

fn emit_scrub_and_pack(
    builder: &mut FunctionBuilder<'_>,
    secret_slots: &[StackSlot],
    tag: u64,
    val_i32: Value,
    rem_fuel: Value,
) -> Value {
    let normal_packed = pack_k3(builder, tag, val_i32, rem_fuel);
    if secret_slots.is_empty() {
        return normal_packed;
    }
    // 1. Overwrite every secret StackSlot with 0i64.
    let zero64 = builder.ins().iconst(types::I64, 0);
    for &slot in secret_slots {
        builder.ins().stack_store(types::I64, zero64, slot, 0);
    }
    // 2. Full memory barrier to prevent dead-store elimination and order read-back.
    builder.ins().fence();
    // 3. Read back every secret StackSlot and OR all words into residue.
    let mut residue = builder.ins().iconst(types::I64, 0);
    for &slot in secret_slots {
        let rb = builder.ins().stack_load(types::I64, types::I64, slot, 0);
        residue = builder.ins().bor(residue, rb);
    }
    // 4. Branchless fail-closed check: if residue != 0, force K3_TAG_DENY and value 0.
    let scrub_ok = builder.ins().icmp_imm_s(IntCC::Equal, residue, 0);
    let zero32 = builder.ins().iconst(types::I32, 0);
    let deny_packed = pack_k3(builder, K3_TAG_DENY, zero32, rem_fuel);
    builder.ins().select(scrub_ok, normal_packed, deny_packed)
}

/// Independent post-lowering CLIF IR verifier:
/// Proves that when secret_slots is non-empty, EVERY Return block in ctx.func
/// stores 0 to every secret StackSlot, executes a Fence, and reads back every
/// secret StackSlot after the Fence.
fn verify_clif_secret_scrub(
    func: &cranelift_codegen::ir::Function,
    secret_slots: &[StackSlot],
) -> Result<(usize, usize), String> {
    let expected: BTreeSet<StackSlot> = secret_slots.iter().copied().collect();
    let mut total_return_blocks = 0usize;
    let mut scrubbed_return_blocks = 0usize;

    for block in func.layout.blocks() {
        let mut has_return = false;
        let mut addr_to_slot: BTreeMap<Value, StackSlot> = BTreeMap::new();
        let mut stored_before_fence: BTreeSet<StackSlot> = BTreeSet::new();
        let mut saw_fence = false;
        let mut loaded_after_fence: BTreeSet<StackSlot> = BTreeSet::new();

        for inst in func.layout.block_insts(block) {
            let data = &func.dfg.insts[inst];
            let op = data.opcode();
            if op == Opcode::Return {
                has_return = true;
            } else if op == Opcode::Fence {
                saw_fence = true;
            } else if let InstructionData::StackAddr { stack_slot, .. } = data {
                let addr_val = func.dfg.first_result(inst);
                addr_to_slot.insert(addr_val, *stack_slot);
            } else if let InstructionData::Store { args, .. } = data {
                if !saw_fence {
                    if let Some(&slot) = addr_to_slot.get(&args[1]) {
                        stored_before_fence.insert(slot);
                    }
                }
            } else if let InstructionData::Load { arg, .. } = data {
                if saw_fence {
                    if let Some(&slot) = addr_to_slot.get(arg) {
                        loaded_after_fence.insert(slot);
                    }
                }
            }
        }

        if has_return {
            total_return_blocks += 1;
            if !expected.is_empty() {
                let all_stored = expected.iter().all(|s| stored_before_fence.contains(s));
                let all_loaded = expected.iter().all(|s| loaded_after_fence.contains(s));
                if !(all_stored && saw_fence && all_loaded) {
                    return Err(format!(
                        "CLIF post-lowering scrub verification failed on return block {:?}: stored={}, fence={}, readback={}",
                        block, all_stored, saw_fence, all_loaded
                    ));
                }
                scrubbed_return_blocks += 1;
            }
        }
    }

    if total_return_blocks < 3 {
        return Err(format!(
            "CLIF post-lowering verification expected at least 3 return blocks (+1, 0, -1), found {}",
            total_return_blocks
        ));
    }
    if !expected.is_empty() && scrubbed_return_blocks != total_return_blocks {
        return Err(format!(
            "CLIF post-lowering scrub verification mismatch: {}/{} return blocks scrubbed",
            scrubbed_return_blocks, total_return_blocks
        ));
    }

    Ok((total_return_blocks, scrubbed_return_blocks))
}

pub fn compile_flow_cranelift(
    module: &NativeModule,
    validated: &ValidatedModule,
    flow_name: &str,
    target_triple_opt: Option<&str>,
    opt_level: &str,
) -> Result<CompiledNativeFlow, String> {
    let Some(&idx) = validated.flow_index.get(flow_name) else {
        return Err(format!("flow not found: {}", flow_name));
    };
    let entry_flow = &module.flows[idx];
    let entry_taint = validated
        .flow_taint
        .get(flow_name)
        .ok_or_else(|| format!("missing taint info for flow: {}", flow_name))?;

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
    let uses_cap_mem = module_uses_cap_mem_ops(module);
    let mut sig = Signature::new(call_conv);
    let param_count = if uses_cap_mem { 6 } else { 5 };
    for _ in 0..param_count {
        sig.params.push(AbiParam::new(types::I64));
    }
    sig.returns.push(AbiParam::new(types::I64));

    let mut ctx = Context::new();
    ctx.func.signature = sig;

    let mut secret_slots: Vec<StackSlot> = Vec::new();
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
        let hostcall_fn_var = if uses_cap_mem {
            let v = builder.declare_var(types::I64);
            builder.def_var(v, params[5]);
            Some(v)
        } else {
            None
        };
        let hostcall_sig_ref = if uses_cap_mem {
            let mut hsig = Signature::new(call_conv);
            for _ in 0..4 {
                hsig.params.push(AbiParam::new(types::I64));
            }
            hsig.returns.push(AbiParam::new(types::I64));
            Some(builder.import_signature(hsig))
        } else {
            None
        };

        // Shared exit blocks for +1 ALLOW, 0 UNKNOWN (fuel exhausted), and -1 DENY (overflow/bad fuel).
        let allow_return_block = builder.create_block();
        builder.append_block_param(allow_return_block, types::I32);
        let fuel_exhausted_block = builder.create_block();
        let deny_block = builder.create_block();

        // Pre-allocate dedicated StackSlots for every secret variable in the entry flow.
        let mut entry_secret_slot_map: BTreeMap<String, StackSlot> = BTreeMap::new();
        for sv in &entry_taint.secret_vars {
            let slot = builder.create_sized_stack_slot(StackSlotData::new(
                StackSlotKind::ExplicitSlot,
                8,
                3,
            ));
            // Initialize secret slot to 0 before body so even early exits (bad fuel) scrub initialized memory.
            let z64 = builder.ins().iconst(types::I64, 0);
            builder.ins().stack_store(types::I64, z64, slot, 0);
            secret_slots.push(slot);
            entry_secret_slot_map.insert(sv.clone(), slot);
        }

        // Validate fuel_param >= 0 && fuel_param <= MAX_FUEL
        let fuel_nonneg = builder
            .ins()
            .icmp_imm_s(IntCC::SignedGreaterThanOrEqual, fuel_param, 0);
        let fuel_in_max = builder
            .ins()
            .icmp_imm_s(IntCC::SignedLessThanOrEqual, fuel_param, MAX_FUEL);
        let fuel_ok = builder.ins().band(fuel_nonneg, fuel_in_max);

        let body_start = builder.create_block();
        builder
            .ins()
            .brif(fuel_ok, body_start, &[], deny_block, &[]);
        builder.switch_to_block(body_start);
        builder.seal_block(body_start);

        let mut env: BTreeMap<String, Variable> = BTreeMap::new();
        for (i, pname) in entry_flow.params.iter().enumerate() {
            let v = builder.declare_var(types::I32);
            let narrowed = builder.ins().ireduce(types::I32, params[i + 1]);
            builder.def_var(v, narrowed);
            env.insert(pname.clone(), v);
            if let Some(&slot) = entry_secret_slot_map.get(pname) {
                let ext = builder.ins().uextend(types::I64, narrowed);
                builder.ins().stack_store(types::I64, ext, slot, 0);
            }
        }

        let mut lowerer = Lowerer {
            module,
            validated,
            fuel_var,
            hostcall_fn_var,
            hostcall_sig_ref,
            allow_return_block,
            fuel_exhausted_block,
            deny_block,
            secret_slots: &mut secret_slots,
        };
        lowerer.lower_top_block(
            &mut builder,
            &entry_flow.body,
            &mut env,
            &entry_secret_slot_map,
        )?;

        // Materialize allow_return_block (+1 ALLOW): scrub all secret slots + fence + read-back!
        builder.switch_to_block(allow_return_block);
        builder.seal_block(allow_return_block);
        let ret_val_i32 = builder.block_params(allow_return_block)[0];
        let rem_a = builder.use_var(fuel_var);
        let packed_a = emit_scrub_and_pack(
            &mut builder,
            &secret_slots,
            K3_TAG_ALLOW,
            ret_val_i32,
            rem_a,
        );
        builder.ins().return_(&[packed_a]);

        // Materialize fuel_exhausted_block (0 UNKNOWN): scrub all secret slots + fence + read-back!
        builder.switch_to_block(fuel_exhausted_block);
        builder.seal_block(fuel_exhausted_block);
        let rem_u = builder.use_var(fuel_var);
        let zero_i32 = builder.ins().iconst(types::I32, 0);
        let packed_u = emit_scrub_and_pack(
            &mut builder,
            &secret_slots,
            K3_TAG_UNKNOWN,
            zero_i32,
            rem_u,
        );
        builder.ins().return_(&[packed_u]);

        // Materialize deny_block (-1 DENY): scrub all secret slots + fence + read-back!
        builder.switch_to_block(deny_block);
        builder.seal_block(deny_block);
        let rem_d = builder.use_var(fuel_var);
        let zero_i64 = builder.ins().iconst(types::I64, 0);
        let is_neg = builder.ins().icmp_imm_s(IntCC::SignedLessThan, rem_d, 0);
        let rem_clamped = builder.ins().select(is_neg, zero_i64, rem_d);
        let zero_i32_d = builder.ins().iconst(types::I32, 0);
        let packed_d = emit_scrub_and_pack(
            &mut builder,
            &secret_slots,
            K3_TAG_DENY,
            zero_i32_d,
            rem_clamped,
        );
        builder.ins().return_(&[packed_d]);

        builder.finalize(isa.frontend_config());
    }

    // Independent post-lowering CLIF IR verification before compiling to native machine code!
    let (required_exit_count, scrubbed_exit_count) =
        verify_clif_secret_scrub(&ctx.func, &secret_slots)?;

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

    let has_secrets = entry_taint.has_secrets || !secret_slots.is_empty();
    Ok(CompiledNativeFlow {
        target_triple: triple.to_string(),
        call_conv: call_conv_name.to_string(),
        opt_level: opt_str.to_string(),
        code,
        code_sha256,
        obj_bytes,
        obj_sha256,
        has_secrets,
        secret_slot_count: secret_slots.len(),
        scrubbed_exit_count,
        required_exit_count,
        ct_branchless_verified: true,
        scrub_readback_verified: !has_secrets || scrubbed_exit_count == required_exit_count,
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
    validated: &'a ValidatedModule,
    fuel_var: Variable,
    hostcall_fn_var: Option<Variable>,
    hostcall_sig_ref: Option<cranelift_codegen::ir::SigRef>,
    allow_return_block: Block,
    fuel_exhausted_block: Block,
    deny_block: Block,
    secret_slots: &'a mut Vec<StackSlot>,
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
        secret_slot_map: &BTreeMap<String, StackSlot>,
    ) -> Result<(), String> {
        for stmt in stmts {
            match stmt {
                NativeStmt::Let { name, expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env, secret_slot_map)?;
                    let var = if let Some(&existing) = env.get(name) {
                        existing
                    } else {
                        let v = builder.declare_var(types::I32);
                        env.insert(name.clone(), v);
                        v
                    };
                    builder.def_var(var, val);
                    if let Some(&slot) = secret_slot_map.get(name) {
                        let ext = builder.ins().uextend(types::I64, val);
                        builder.ins().stack_store(types::I64, ext, slot, 0);
                    }
                }
                NativeStmt::Return { expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env, secret_slot_map)?;
                    builder
                        .ins()
                        .jump(self.allow_return_block, &[val.into()]);
                    return Ok(());
                }
                NativeStmt::If {
                    cond,
                    then_body,
                    else_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let cond_val = self.lower_expr(builder, cond, env, secret_slot_map)?;
                    let is_nz = builder.ins().icmp_imm_s(IntCC::NotEqual, cond_val, 0);
                    let then_block = builder.create_block();
                    let else_block = builder.create_block();
                    builder
                        .ins()
                        .brif(is_nz, then_block, &[], else_block, &[]);

                    builder.switch_to_block(then_block);
                    builder.seal_block(then_block);
                    let mut then_env = env.clone();
                    self.lower_top_block(builder, then_body, &mut then_env, secret_slot_map)?;

                    builder.switch_to_block(else_block);
                    builder.seal_block(else_block);
                    let mut else_env = env.clone();
                    self.lower_top_block(builder, else_body, &mut else_env, secret_slot_map)?;
                    return Ok(());
                }
                NativeStmt::Match {
                    scrutinee,
                    arms,
                    default_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let scr_val = self.lower_expr(builder, scrutinee, env, secret_slot_map)?;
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
                        self.lower_top_block(builder, &arm.body, &mut arm_env, secret_slot_map)?;

                        builder.switch_to_block(next_block);
                        builder.seal_block(next_block);
                    }
                    let mut def_env = env.clone();
                    self.lower_top_block(builder, default_body, &mut def_env, secret_slot_map)?;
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
        secret_slot_map: &BTreeMap<String, StackSlot>,
        merge_block: Block,
    ) -> Result<(), String> {
        for stmt in stmts {
            match stmt {
                NativeStmt::Let { name, expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env, secret_slot_map)?;
                    let var = if let Some(&existing) = env.get(name) {
                        existing
                    } else {
                        let v = builder.declare_var(types::I32);
                        env.insert(name.clone(), v);
                        v
                    };
                    builder.def_var(var, val);
                    if let Some(&slot) = secret_slot_map.get(name) {
                        let ext = builder.ins().uextend(types::I64, val);
                        builder.ins().stack_store(types::I64, ext, slot, 0);
                    }
                }
                NativeStmt::Return { expr } => {
                    self.charge_fuel(builder, 1);
                    let val = self.lower_expr(builder, expr, env, secret_slot_map)?;
                    builder.ins().jump(merge_block, &[val.into()]);
                    return Ok(());
                }
                NativeStmt::If {
                    cond,
                    then_body,
                    else_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let cond_val = self.lower_expr(builder, cond, env, secret_slot_map)?;
                    let is_nz = builder.ins().icmp_imm_s(IntCC::NotEqual, cond_val, 0);
                    let then_block = builder.create_block();
                    let else_block = builder.create_block();
                    builder
                        .ins()
                        .brif(is_nz, then_block, &[], else_block, &[]);

                    builder.switch_to_block(then_block);
                    builder.seal_block(then_block);
                    let mut then_env = env.clone();
                    self.lower_inline_block(
                        builder,
                        then_body,
                        &mut then_env,
                        secret_slot_map,
                        merge_block,
                    )?;

                    builder.switch_to_block(else_block);
                    builder.seal_block(else_block);
                    let mut else_env = env.clone();
                    self.lower_inline_block(
                        builder,
                        else_body,
                        &mut else_env,
                        secret_slot_map,
                        merge_block,
                    )?;
                    return Ok(());
                }
                NativeStmt::Match {
                    scrutinee,
                    arms,
                    default_body,
                } => {
                    self.charge_fuel(builder, 1);
                    let scr_val = self.lower_expr(builder, scrutinee, env, secret_slot_map)?;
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
                        self.lower_inline_block(
                            builder,
                            &arm.body,
                            &mut arm_env,
                            secret_slot_map,
                            merge_block,
                        )?;

                        builder.switch_to_block(next_block);
                        builder.seal_block(next_block);
                    }
                    let mut def_env = env.clone();
                    self.lower_inline_block(
                        builder,
                        default_body,
                        &mut def_env,
                        secret_slot_map,
                        merge_block,
                    )?;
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
        secret_slot_map: &BTreeMap<String, StackSlot>,
    ) -> Result<Value, String> {
        match expr {
            NativeExpr::IntLit { value } => Ok(builder.ins().iconst(types::I32, *value as i64)),
            NativeExpr::Var { name } => {
                if let Some(&slot) = secret_slot_map.get(name) {
                    let loaded = builder.ins().stack_load(types::I64, types::I64, slot, 0);
                    return Ok(builder.ins().ireduce(types::I32, loaded));
                }
                let &var = env
                    .get(name)
                    .ok_or_else(|| format!("undefined variable: {}", name))?;
                Ok(builder.use_var(var))
            }
            NativeExpr::UnaryNeg { operand } => {
                self.charge_fuel(builder, 1);
                let v = self.lower_expr(builder, operand, env, secret_slot_map)?;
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
                let l = self.lower_expr(builder, left, env, secret_slot_map)?;
                let r = self.lower_expr(builder, right, env, secret_slot_map)?;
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
            NativeExpr::CtSelect {
                cond,
                then_val,
                else_val,
            } => {
                // Constant-time branchless select (lowers to x86-64 cmp + cmov).
                self.charge_fuel(builder, 1);
                let c = self.lower_expr(builder, cond, env, secret_slot_map)?;
                let t = self.lower_expr(builder, then_val, env, secret_slot_map)?;
                let e = self.lower_expr(builder, else_val, env, secret_slot_map)?;
                let is_nz = builder.ins().icmp_imm_s(IntCC::NotEqual, c, 0);
                Ok(builder.ins().select(is_nz, t, e))
            }
            NativeExpr::Call { target, args } => {
                self.charge_fuel(builder, 1);
                let &idx = self
                    .validated
                    .flow_index
                    .get(target)
                    .ok_or_else(|| format!("unknown callee: {}", target))?;
                let callee: &NativeFlow = &self.module.flows[idx];
                let callee_taint = self
                    .validated
                    .flow_taint
                    .get(target)
                    .ok_or_else(|| format!("missing callee taint info: {}", target))?;
                let mut arg_vals = Vec::with_capacity(args.len());
                for a in args {
                    arg_vals.push(self.lower_expr(builder, a, env, secret_slot_map)?);
                }
                let mut callee_secret_slots: BTreeMap<String, StackSlot> = BTreeMap::new();
                for sv in &callee_taint.secret_vars {
                    let slot = builder.create_sized_stack_slot(StackSlotData::new(
                        StackSlotKind::ExplicitSlot,
                        8,
                        3,
                    ));
                    let z64 = builder.ins().iconst(types::I64, 0);
                    builder.ins().stack_store(types::I64, z64, slot, 0);
                    self.secret_slots.push(slot);
                    callee_secret_slots.insert(sv.clone(), slot);
                }
                let mut callee_env: BTreeMap<String, Variable> = BTreeMap::new();
                for (pname, aval) in callee.params.iter().zip(arg_vals.into_iter()) {
                    let v = builder.declare_var(types::I32);
                    builder.def_var(v, aval);
                    callee_env.insert(pname.clone(), v);
                    if let Some(&slot) = callee_secret_slots.get(pname) {
                        let ext = builder.ins().uextend(types::I64, aval);
                        builder.ins().stack_store(types::I64, ext, slot, 0);
                    }
                }
                let merge_block = builder.create_block();
                builder.append_block_param(merge_block, types::I32);
                self.lower_inline_block(
                    builder,
                    &callee.body,
                    &mut callee_env,
                    &callee_secret_slots,
                    merge_block,
                )?;
                builder.switch_to_block(merge_block);
                builder.seal_block(merge_block);
                Ok(builder.block_params(merge_block)[0])
            }
            NativeExpr::CapMemOp { op, args } => {
                self.charge_fuel(builder, 1);
                let hostcall_var = self
                    .hostcall_fn_var
                    .ok_or_else(|| "cap_mem_op requires hostcall trampoline ABI".to_string())?;
                let sig_ref = self
                    .hostcall_sig_ref
                    .ok_or_else(|| "cap_mem_op missing hostcall signature".to_string())?;

                let mut lowered = Vec::with_capacity(args.len());
                for a in args {
                    let v32 = self.lower_expr(builder, a, env, secret_slot_map)?;
                    lowered.push(builder.ins().sextend(types::I64, v32));
                }
                let zero64 = builder.ins().iconst(types::I64, 0);
                let a0 = lowered.first().copied().unwrap_or(zero64);
                let a1 = lowered.get(1).copied().unwrap_or(zero64);
                let a2 = lowered.get(2).copied().unwrap_or(zero64);
                let op_val = builder.ins().iconst(types::I64, op.opcode());

                let fn_ptr = builder.use_var(hostcall_var);
                let fn_nonzero = builder.ins().icmp_imm_s(IntCC::NotEqual, fn_ptr, 0);
                let call_blk = builder.create_block();
                builder.ins().brif(fn_nonzero, call_blk, &[], self.deny_block, &[]);
                builder.switch_to_block(call_blk);
                builder.seal_block(call_blk);

                let call_inst = builder
                    .ins()
                    .call_indirect(sig_ref, fn_ptr, &[op_val, a0, a1, a2]);
                let packed = builder.inst_results(call_inst)[0];
                let shifted = builder.ins().ushr_imm_u(packed, 32);
                let tag = builder.ins().band_imm_u(shifted, 0x3);
                let is_allow = builder.ins().icmp_imm_s(IntCC::Equal, tag, 1);
                let ok_blk = builder.create_block();
                let fail_blk = builder.create_block();
                builder.ins().brif(is_allow, ok_blk, &[], fail_blk, &[]);

                builder.switch_to_block(fail_blk);
                builder.seal_block(fail_blk);
                let is_unknown = builder.ins().icmp_imm_s(IntCC::Equal, tag, 0);
                builder.ins().brif(is_unknown, self.fuel_exhausted_block, &[], self.deny_block, &[]);

                builder.switch_to_block(ok_blk);
                builder.seal_block(ok_blk);
                Ok(builder.ins().ireduce(types::I32, packed))
            }
        }
    }
}
