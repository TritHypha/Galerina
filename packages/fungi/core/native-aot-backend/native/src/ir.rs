#![forbid(unsafe_code)]

use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_FLOWS: usize = 64;
pub const MAX_PARAMS: usize = 4;
pub const MAX_DEPTH: usize = 64;
pub const MAX_NODES: usize = 1024;
pub const MAX_FUEL: i64 = 0x3fff_ffff;
pub const NATIVE_SUBSET_SCHEMA_V2: &str = "galerina.native-subset-ir.v2";

#[derive(Debug, Clone)]
pub enum IrError {
    Unknown(String),
    Deny(String),
}

impl IrError {
    pub fn k3_verdict(&self) -> i32 {
        match self {
            IrError::Unknown(_) => 0,
            IrError::Deny(_) => -1,
        }
    }

    pub fn message(&self) -> &str {
        match self {
            IrError::Unknown(s) => s.as_str(),
            IrError::Deny(s) => s.as_str(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct NativeModule {
    pub schema: String,
    pub gir_v2_hash: String,
    pub flows: Vec<NativeFlow>,
}

pub const MAX_CFG_BLOCKS: usize = 512;
pub const MAX_CFG_OPS_PER_BLOCK: usize = 1024;

#[derive(Debug, Clone)]
pub struct GirCfgTerminator {
    pub kind: String,
    pub target: Option<i32>,
    pub then_target: Option<i32>,
    pub else_target: Option<i32>,
    pub targets: Vec<i32>,
    pub secret_condition: bool,
}

#[derive(Debug, Clone)]
pub struct GirCfgBlock {
    pub id: i32,
    pub ops: Vec<String>,
    pub terminator: GirCfgTerminator,
}

#[derive(Debug, Clone)]
pub struct NativeFlow {
    pub name: String,
    pub params: Vec<String>,
    pub secret_params: Vec<String>,
    pub body: Vec<NativeStmt>,
    pub gir_cfg_blocks: Vec<GirCfgBlock>,
}

#[derive(Debug, Clone)]
pub enum NativeStmt {
    Let {
        name: String,
        expr: NativeExpr,
    },
    Return {
        expr: NativeExpr,
    },
    If {
        cond: NativeExpr,
        then_body: Vec<NativeStmt>,
        else_body: Vec<NativeStmt>,
    },
    Match {
        scrutinee: NativeExpr,
        arms: Vec<NativeMatchArm>,
        default_body: Vec<NativeStmt>,
    },
}

#[derive(Debug, Clone)]
pub struct NativeMatchArm {
    pub value: i32,
    pub body: Vec<NativeStmt>,
}

#[derive(Debug, Clone)]
pub enum NativeExpr {
    IntLit {
        value: i32,
    },
    Var {
        name: String,
    },
    UnaryNeg {
        operand: Box<NativeExpr>,
    },
    BinOp {
        op: BinOpKind,
        left: Box<NativeExpr>,
        right: Box<NativeExpr>,
    },
    CtSelect {
        cond: Box<NativeExpr>,
        then_val: Box<NativeExpr>,
        else_val: Box<NativeExpr>,
    },
    Call {
        target: String,
        args: Vec<NativeExpr>,
    },
    CapMemOp {
        op: CapMemOpKind,
        args: Vec<NativeExpr>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapMemOpKind {
    AllocSecret = 1,
    WriteI32 = 2,
    ReadI32 = 3,
    FreeErase = 4,
}

impl CapMemOpKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            CapMemOpKind::AllocSecret => "alloc_secret",
            CapMemOpKind::WriteI32 => "write_i32",
            CapMemOpKind::ReadI32 => "read_i32",
            CapMemOpKind::FreeErase => "free_erase",
        }
    }

    pub fn expected_arity(&self) -> usize {
        match self {
            CapMemOpKind::AllocSecret => 1,
            CapMemOpKind::WriteI32 => 3,
            CapMemOpKind::ReadI32 => 2,
            CapMemOpKind::FreeErase => 1,
        }
    }

    pub fn opcode(&self) -> i64 {
        *self as i64
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BinOpKind {
    Add,
    Sub,
    Mul,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    BitAnd,
    BitOr,
    BitXor,
}

impl BinOpKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            BinOpKind::Add => "add",
            BinOpKind::Sub => "sub",
            BinOpKind::Mul => "mul",
            BinOpKind::Eq => "eq",
            BinOpKind::Ne => "ne",
            BinOpKind::Lt => "lt",
            BinOpKind::Le => "le",
            BinOpKind::Gt => "gt",
            BinOpKind::Ge => "ge",
            BinOpKind::BitAnd => "bit_and",
            BinOpKind::BitOr => "bit_or",
            BinOpKind::BitXor => "bit_xor",
        }
    }
}

#[derive(Debug, Clone)]
pub struct FlowTaintInfo {
    pub has_secrets: bool,
    pub secret_vars: BTreeSet<String>,
    pub returns_tainted: bool,
    pub returns_ct_verdict: bool,
}

#[derive(Debug, Clone)]
pub struct ValidatedModule {
    pub flow_index: BTreeMap<String, usize>,
    pub flow_taint: BTreeMap<String, FlowTaintInfo>,
    pub canonical_module_sha256: String,
}

fn req_str(v: &Value, field: &str) -> Result<String, IrError> {
    v.get(field)
        .and_then(|x| x.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| IrError::Deny(format!("missing or non-string field: {}", field)))
}

fn req_i32(v: &Value, field: &str) -> Result<i32, IrError> {
    let n = v
        .get(field)
        .and_then(|x| x.as_i64())
        .ok_or_else(|| IrError::Deny(format!("missing or non-integer field: {}", field)))?;
    i32::try_from(n).map_err(|_| IrError::Deny(format!("integer out of i32 range: {}", n)))
}

fn parse_expr(v: &Value, depth: usize) -> Result<NativeExpr, IrError> {
    if depth > MAX_DEPTH {
        return Err(IrError::Deny("expression nesting depth limit exceeded".to_string()));
    }
    let kind = req_str(v, "kind")?;
    match kind.as_str() {
        "int_lit" => Ok(NativeExpr::IntLit {
            value: req_i32(v, "value")?,
        }),
        "var" => Ok(NativeExpr::Var {
            name: req_str(v, "name")?,
        }),
        "unary_neg" => {
            let op = v
                .get("operand")
                .ok_or_else(|| IrError::Deny("unary_neg missing operand".to_string()))?;
            Ok(NativeExpr::UnaryNeg {
                operand: Box::new(parse_expr(op, depth + 1)?),
            })
        }
        "bin_op" => {
            let op_str = req_str(v, "op")?;
            let op = match op_str.as_str() {
                "add" => BinOpKind::Add,
                "sub" => BinOpKind::Sub,
                "mul" => BinOpKind::Mul,
                "eq" => BinOpKind::Eq,
                "ne" => BinOpKind::Ne,
                "lt" => BinOpKind::Lt,
                "le" => BinOpKind::Le,
                "gt" => BinOpKind::Gt,
                "ge" => BinOpKind::Ge,
                "bit_and" => BinOpKind::BitAnd,
                "bit_or" => BinOpKind::BitOr,
                "bit_xor" => BinOpKind::BitXor,
                other => return Err(IrError::Deny(format!("unsupported bin_op: {}", other))),
            };
            let left = v
                .get("left")
                .ok_or_else(|| IrError::Deny("bin_op missing left".to_string()))?;
            let right = v
                .get("right")
                .ok_or_else(|| IrError::Deny("bin_op missing right".to_string()))?;
            Ok(NativeExpr::BinOp {
                op,
                left: Box::new(parse_expr(left, depth + 1)?),
                right: Box::new(parse_expr(right, depth + 1)?),
            })
        }
        "ct_select" => {
            let cond = v
                .get("cond")
                .ok_or_else(|| IrError::Deny("ct_select missing cond".to_string()))?;
            let then_val = v
                .get("then_val")
                .ok_or_else(|| IrError::Deny("ct_select missing then_val".to_string()))?;
            let else_val = v
                .get("else_val")
                .ok_or_else(|| IrError::Deny("ct_select missing else_val".to_string()))?;
            Ok(NativeExpr::CtSelect {
                cond: Box::new(parse_expr(cond, depth + 1)?),
                then_val: Box::new(parse_expr(then_val, depth + 1)?),
                else_val: Box::new(parse_expr(else_val, depth + 1)?),
            })
        }
        "call" => {
            let target = req_str(v, "target")?;
            let args_val = v
                .get("args")
                .and_then(|x| x.as_array())
                .ok_or_else(|| IrError::Deny("call missing args array".to_string()))?;
            if args_val.len() > MAX_PARAMS {
                return Err(IrError::Deny(format!(
                    "call to {} has {} args (max {})",
                    target,
                    args_val.len(),
                    MAX_PARAMS
                )));
            }
            let mut args = Vec::with_capacity(args_val.len());
            for a in args_val {
                args.push(parse_expr(a, depth + 1)?);
            }
            Ok(NativeExpr::Call { target, args })
        }
        "cap_mem_op" => {
            let op_str = req_str(v, "op")?;
            let op = match op_str.as_str() {
                "alloc_secret" => CapMemOpKind::AllocSecret,
                "write_i32" => CapMemOpKind::WriteI32,
                "read_i32" => CapMemOpKind::ReadI32,
                "free_erase" => CapMemOpKind::FreeErase,
                other => return Err(IrError::Deny(format!("unsupported cap_mem_op: {}", other))),
            };
            let args_val = v
                .get("args")
                .and_then(|x| x.as_array())
                .ok_or_else(|| IrError::Deny("cap_mem_op missing args array".to_string()))?;
            if args_val.len() != op.expected_arity() {
                return Err(IrError::Deny(format!(
                    "cap_mem_op {} expects {} args, got {}",
                    op.as_str(),
                    op.expected_arity(),
                    args_val.len()
                )));
            }
            let mut args = Vec::with_capacity(args_val.len());
            for a in args_val {
                args.push(parse_expr(a, depth + 1)?);
            }
            Ok(NativeExpr::CapMemOp { op, args })
        }
        other => Err(IrError::Deny(format!("unsupported expr kind: {}", other))),
    }
}

fn parse_block(v: &Value, depth: usize) -> Result<Vec<NativeStmt>, IrError> {
    if depth > MAX_DEPTH {
        return Err(IrError::Deny("block nesting depth limit exceeded".to_string()));
    }
    let arr = v
        .as_array()
        .ok_or_else(|| IrError::Deny("expected statement array".to_string()))?;
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        let kind = req_str(item, "kind")?;
        let stmt = match kind.as_str() {
            "let" => {
                let name = req_str(item, "name")?;
                let expr = item
                    .get("expr")
                    .ok_or_else(|| IrError::Deny("let missing expr".to_string()))?;
                NativeStmt::Let {
                    name,
                    expr: parse_expr(expr, depth + 1)?,
                }
            }
            "return" => {
                let expr = item
                    .get("expr")
                    .ok_or_else(|| IrError::Deny("return missing expr".to_string()))?;
                NativeStmt::Return {
                    expr: parse_expr(expr, depth + 1)?,
                }
            }
            "if" => {
                let cond = item
                    .get("cond")
                    .ok_or_else(|| IrError::Deny("if missing cond".to_string()))?;
                let then_b = item
                    .get("then_body")
                    .ok_or_else(|| IrError::Deny("if missing then_body".to_string()))?;
                let else_b = item
                    .get("else_body")
                    .ok_or_else(|| IrError::Deny("if missing else_body".to_string()))?;
                NativeStmt::If {
                    cond: parse_expr(cond, depth + 1)?,
                    then_body: parse_block(then_b, depth + 1)?,
                    else_body: parse_block(else_b, depth + 1)?,
                }
            }
            "match" => {
                let scr = item
                    .get("scrutinee")
                    .ok_or_else(|| IrError::Deny("match missing scrutinee".to_string()))?;
                let arms_arr = item
                    .get("arms")
                    .and_then(|x| x.as_array())
                    .ok_or_else(|| IrError::Deny("match missing arms array".to_string()))?;
                let def_b = item
                    .get("default_body")
                    .ok_or_else(|| IrError::Deny("match missing default_body".to_string()))?;
                let mut arms = Vec::with_capacity(arms_arr.len());
                for a in arms_arr {
                    let val = req_i32(a, "value")?;
                    let body_v = a
                        .get("body")
                        .ok_or_else(|| IrError::Deny("match arm missing body".to_string()))?;
                    arms.push(NativeMatchArm {
                        value: val,
                        body: parse_block(body_v, depth + 1)?,
                    });
                }
                NativeStmt::Match {
                    scrutinee: parse_expr(scr, depth + 1)?,
                    arms,
                    default_body: parse_block(def_b, depth + 1)?,
                }
            }
            other => return Err(IrError::Deny(format!("unsupported stmt kind: {}", other))),
        };
        out.push(stmt);
    }
    Ok(out)
}

pub fn parse_module(v: &Value) -> Result<NativeModule, IrError> {
    let schema = req_str(v, "schema")?;
    let gir_v2_hash = req_str(v, "gir_v2_hash")?;
    let flows_arr = v
        .get("flows")
        .and_then(|x| x.as_array())
        .ok_or_else(|| IrError::Deny("module missing flows array".to_string()))?;
    let mut flows = Vec::with_capacity(flows_arr.len());
    for f in flows_arr {
        let name = req_str(f, "name")?;
        let params_arr = f
            .get("params")
            .and_then(|x| x.as_array())
            .ok_or_else(|| IrError::Deny(format!("flow {} missing params array", name)))?;
        let mut params = Vec::with_capacity(params_arr.len());
        for p in params_arr {
            let ps = p
                .as_str()
                .ok_or_else(|| IrError::Deny(format!("flow {} has non-string param", name)))?;
            params.push(ps.to_string());
        }
        // Zero-trust taint requirement: missing secret_params returns 0 UNKNOWN (never defaults to safe).
        let sp_val = match f.get("secret_params") {
            Some(x) => x,
            None => {
                return Err(IrError::Unknown(format!(
                    "flow {} missing explicit secret_params taint declaration (K3 0 UNKNOWN)",
                    name
                )));
            }
        };
        let sp_arr = sp_val
            .as_array()
            .ok_or_else(|| IrError::Deny(format!("flow {} secret_params must be array", name)))?;
        let mut secret_params = Vec::with_capacity(sp_arr.len());
        for sp in sp_arr {
            let s = sp
                .as_str()
                .ok_or_else(|| IrError::Deny(format!("flow {} has non-string secret_param", name)))?;
            secret_params.push(s.to_string());
        }
        let body_val = f
            .get("body")
            .ok_or_else(|| IrError::Deny(format!("flow {} missing body", name)))?;
        let body = parse_block(body_val, 0)?;
        let cfg_val = match f.get("gir_cfg_blocks") {
            Some(x) => x,
            None => {
                return Err(IrError::Unknown(format!(
                    "flow {} missing Slice 92 gir_cfg_blocks block-level CFG (K3 0 UNKNOWN)",
                    name
                )));
            }
        };
        let gir_cfg_blocks = parse_gir_cfg_blocks(&name, cfg_val)?;
        flows.push(NativeFlow {
            name,
            params,
            secret_params,
            body,
            gir_cfg_blocks,
        });
    }
    Ok(NativeModule {
        schema,
        gir_v2_hash,
        flows,
    })
}

fn push_framed_str(h: &mut Sha256, s: &str) {
    let len_bytes = (s.len() as u32).to_be_bytes();
    h.update(len_bytes);
    h.update(s.as_bytes());
}

fn push_framed_u32(h: &mut Sha256, n: u32) {
    h.update(n.to_be_bytes());
}

fn push_framed_i32(h: &mut Sha256, n: i32) {
    h.update(n.to_be_bytes());
}

fn hash_expr(h: &mut Sha256, expr: &NativeExpr) {
    match expr {
        NativeExpr::IntLit { value } => {
            push_framed_str(h, "int_lit");
            push_framed_i32(h, *value);
        }
        NativeExpr::Var { name } => {
            push_framed_str(h, "var");
            push_framed_str(h, name);
        }
        NativeExpr::UnaryNeg { operand } => {
            push_framed_str(h, "unary_neg");
            hash_expr(h, operand);
        }
        NativeExpr::BinOp { op, left, right } => {
            push_framed_str(h, "bin_op");
            push_framed_str(h, op.as_str());
            hash_expr(h, left);
            hash_expr(h, right);
        }
        NativeExpr::CtSelect {
            cond,
            then_val,
            else_val,
        } => {
            push_framed_str(h, "ct_select");
            hash_expr(h, cond);
            hash_expr(h, then_val);
            hash_expr(h, else_val);
        }
        NativeExpr::Call { target, args } => {
            push_framed_str(h, "call");
            push_framed_str(h, target);
            push_framed_u32(h, args.len() as u32);
            for a in args {
                hash_expr(h, a);
            }
        }
        NativeExpr::CapMemOp { op, args } => {
            push_framed_str(h, "cap_mem_op");
            push_framed_str(h, op.as_str());
            push_framed_u32(h, args.len() as u32);
            for a in args {
                hash_expr(h, a);
            }
        }
    }
}

fn hash_block(h: &mut Sha256, stmts: &[NativeStmt]) {
    push_framed_u32(h, stmts.len() as u32);
    for s in stmts {
        match s {
            NativeStmt::Let { name, expr } => {
                push_framed_str(h, "let");
                push_framed_str(h, name);
                hash_expr(h, expr);
            }
            NativeStmt::Return { expr } => {
                push_framed_str(h, "return");
                hash_expr(h, expr);
            }
            NativeStmt::If {
                cond,
                then_body,
                else_body,
            } => {
                push_framed_str(h, "if");
                hash_expr(h, cond);
                hash_block(h, then_body);
                hash_block(h, else_body);
            }
            NativeStmt::Match {
                scrutinee,
                arms,
                default_body,
            } => {
                push_framed_str(h, "match");
                hash_expr(h, scrutinee);
                push_framed_u32(h, arms.len() as u32);
                for a in arms {
                    push_framed_i32(h, a.value);
                    hash_block(h, &a.body);
                }
                hash_block(h, default_body);
            }
        }
    }
}

pub fn canonical_module_sha256(module: &NativeModule) -> String {
    let mut h = Sha256::new();
    push_framed_str(&mut h, "galerina.native-module-canonical.v2");
    push_framed_str(&mut h, &module.schema);
    push_framed_str(&mut h, &module.gir_v2_hash);
    push_framed_u32(&mut h, module.flows.len() as u32);
    for f in &module.flows {
        push_framed_str(&mut h, &f.name);
        push_framed_u32(&mut h, f.params.len() as u32);
        for p in &f.params {
            push_framed_str(&mut h, p);
        }
        push_framed_u32(&mut h, f.secret_params.len() as u32);
        for sp in &f.secret_params {
            push_framed_str(&mut h, sp);
        }
        hash_block(&mut h, &f.body);
        hash_gir_cfg_blocks(&mut h, &f.gir_cfg_blocks);
    }
    let digest = h.finalize();
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{:02x}", b));
    }
    out
}

pub fn is_valid_hex_len(s: &str, expected_len: usize) -> bool {
    if s.len() != expected_len {
        return false;
    }
    s.bytes()
        .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn constant_time_eq_bytes(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

#[derive(Debug, Clone, Copy)]
struct ExprTaint {
    tainted: bool,
    is_ct_verdict: bool,
}

pub fn validate_module(module: &NativeModule) -> Result<ValidatedModule, IrError> {
    if module.schema != NATIVE_SUBSET_SCHEMA_V2 {
        return Err(IrError::Deny(format!(
            "unsupported IR schema: {}",
            module.schema
        )));
    }
    if !is_valid_hex_len(&module.gir_v2_hash, 64) {
        return Err(IrError::Deny(
            "gir_v2_hash must be 64 lowercase hex chars".to_string(),
        ));
    }
    if module.flows.is_empty() || module.flows.len() > MAX_FLOWS {
        return Err(IrError::Deny(format!(
            "flow count out of bounds: {}",
            module.flows.len()
        )));
    }

    let mut flow_index = BTreeMap::new();
    for (idx, flow) in module.flows.iter().enumerate() {
        if flow.name.is_empty() || flow.name.len() > 128 {
            return Err(IrError::Deny("invalid flow name".to_string()));
        }
        if flow_index.insert(flow.name.clone(), idx).is_some() {
            return Err(IrError::Deny(format!(
                "duplicate flow name: {}",
                flow.name
            )));
        }
        if flow.params.len() > MAX_PARAMS {
            return Err(IrError::Deny(format!(
                "flow {} has {} params (max {})",
                flow.name,
                flow.params.len(),
                MAX_PARAMS
            )));
        }
        let mut seen_params = BTreeSet::new();
        for p in &flow.params {
            if p.is_empty() || !seen_params.insert(p.clone()) {
                return Err(IrError::Deny(format!(
                    "invalid or duplicate param {} in {}",
                    p, flow.name
                )));
            }
        }
        let mut seen_secrets = BTreeSet::new();
        for sp in &flow.secret_params {
            if !seen_params.contains(sp) {
                return Err(IrError::Deny(format!(
                    "secret_param {} is not a declared param of flow {}",
                    sp, flow.name
                )));
            }
            if !seen_secrets.insert(sp.clone()) {
                return Err(IrError::Deny(format!(
                    "duplicate secret_param {} in flow {}",
                    sp, flow.name
                )));
            }
        }
    }

    // Pass 1: structural, scope, termination, arity, and call-graph edges.
    let mut edges: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for flow in &module.flows {
        let mut scope: BTreeSet<String> = flow.params.iter().cloned().collect();
        let mut nodes = 0usize;
        let mut callees = BTreeSet::new();
        let terminates = validate_block_structure(
            &flow.body,
            &mut scope,
            &module.flows,
            &flow_index,
            &mut callees,
            0,
            &mut nodes,
        )?;
        if !terminates {
            return Err(IrError::Deny(format!(
                "flow {} does not terminate on all paths",
                flow.name
            )));
        }
        edges.insert(flow.name.clone(), callees);
    }

    // Pass 2: acyclicity + topological order (callees before callers).
    let mut state: BTreeMap<String, u8> = BTreeMap::new();
    let mut topo_order: Vec<String> = Vec::with_capacity(module.flows.len());
    for flow in &module.flows {
        check_acyclic_topo(&flow.name, &edges, &mut state, &mut topo_order)?;
    }

    // Pass 3: independent compiler-derived secret taint & constant-time verification.
    let mut flow_taint: BTreeMap<String, FlowTaintInfo> = BTreeMap::new();
    for fname in &topo_order {
        let flow = &module.flows[flow_index[fname]];
        let mut taint_env: BTreeMap<String, ExprTaint> = BTreeMap::new();
        let mut secret_vars: BTreeSet<String> = BTreeSet::new();
        let secret_param_set: BTreeSet<&str> =
            flow.secret_params.iter().map(|s| s.as_str()).collect();
        for p in &flow.params {
            let is_sec = secret_param_set.contains(p.as_str());
            taint_env.insert(
                p.clone(),
                ExprTaint {
                    tainted: is_sec,
                    is_ct_verdict: false,
                },
            );
            if is_sec {
                secret_vars.insert(p.clone());
            }
        }
        let mut any_tainted_return = false;
        let mut all_tainted_returns_ct_verdict = true;
        validate_block_taint(
            &flow.name,
            &flow.body,
            &mut taint_env,
            &mut secret_vars,
            &module.flows,
            &flow_index,
            &flow_taint,
            &mut any_tainted_return,
            &mut all_tainted_returns_ct_verdict,
        )?;
        let has_secrets = !secret_vars.is_empty();
        flow_taint.insert(
            flow.name.clone(),
            FlowTaintInfo {
                has_secrets,
                secret_vars,
                returns_tainted: any_tainted_return,
                returns_ct_verdict: any_tainted_return && all_tainted_returns_ct_verdict,
            },
        );
    }

    // Pass 4 (Slice 94): independent Rust verification of Slice 92 block-level GIR v2 CFG guards.
    for flow in &module.flows {
        let taint = &flow_taint[&flow.name];
        validate_flow_cfg_guards(flow, taint)?;
    }

    let canonical_sha = canonical_module_sha256(module);
    Ok(ValidatedModule {
        flow_index,
        flow_taint,
        canonical_module_sha256: canonical_sha,
    })
}

fn check_acyclic_topo(
    name: &str,
    edges: &BTreeMap<String, BTreeSet<String>>,
    state: &mut BTreeMap<String, u8>,
    topo_order: &mut Vec<String>,
) -> Result<(), IrError> {
    match state.get(name).copied().unwrap_or(0) {
        1 => {
            return Err(IrError::Deny(format!(
                "recursive call cycle involving {}",
                name
            )))
        }
        2 => return Ok(()),
        _ => {}
    }
    state.insert(name.to_string(), 1);
    if let Some(callees) = edges.get(name) {
        for callee in callees {
            check_acyclic_topo(callee, edges, state, topo_order)?;
        }
    }
    state.insert(name.to_string(), 2);
    topo_order.push(name.to_string());
    Ok(())
}

fn validate_block_structure(
    stmts: &[NativeStmt],
    scope: &mut BTreeSet<String>,
    flows: &[NativeFlow],
    flow_index: &BTreeMap<String, usize>,
    callees: &mut BTreeSet<String>,
    depth: usize,
    nodes: &mut usize,
) -> Result<bool, IrError> {
    if depth > MAX_DEPTH {
        return Err(IrError::Deny("nesting depth limit exceeded".to_string()));
    }
    if stmts.is_empty() {
        return Err(IrError::Deny(
            "empty block without explicit exit".to_string(),
        ));
    }
    let mut terminated = false;
    for stmt in stmts {
        if terminated {
            return Err(IrError::Deny(
                "unreachable statement after explicit exit".to_string(),
            ));
        }
        *nodes += 1;
        if *nodes > MAX_NODES {
            return Err(IrError::Deny("IR node limit exceeded".to_string()));
        }
        match stmt {
            NativeStmt::Let { name, expr } => {
                if name.is_empty() || name.len() > 128 {
                    return Err(IrError::Deny("invalid let binding name".to_string()));
                }
                validate_expr_structure(expr, scope, flows, flow_index, callees, depth + 1, nodes)?;
                scope.insert(name.clone());
            }
            NativeStmt::Return { expr } => {
                validate_expr_structure(expr, scope, flows, flow_index, callees, depth + 1, nodes)?;
                terminated = true;
            }
            NativeStmt::If {
                cond,
                then_body,
                else_body,
            } => {
                validate_expr_structure(cond, scope, flows, flow_index, callees, depth + 1, nodes)?;
                let mut then_scope = scope.clone();
                let mut else_scope = scope.clone();
                let t_term = validate_block_structure(
                    then_body,
                    &mut then_scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                let e_term = validate_block_structure(
                    else_body,
                    &mut else_scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                if !t_term || !e_term {
                    return Err(IrError::Deny(
                        "if branch missing explicit exit".to_string(),
                    ));
                }
                terminated = true;
            }
            NativeStmt::Match {
                scrutinee,
                arms,
                default_body,
            } => {
                validate_expr_structure(
                    scrutinee,
                    scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                let mut seen_vals = BTreeSet::new();
                for arm in arms {
                    if !seen_vals.insert(arm.value) {
                        return Err(IrError::Deny(format!(
                            "duplicate match arm value: {}",
                            arm.value
                        )));
                    }
                    let mut arm_scope = scope.clone();
                    let a_term = validate_block_structure(
                        &arm.body,
                        &mut arm_scope,
                        flows,
                        flow_index,
                        callees,
                        depth + 1,
                        nodes,
                    )?;
                    if !a_term {
                        return Err(IrError::Deny(
                            "match arm missing explicit exit".to_string(),
                        ));
                    }
                }
                let mut def_scope = scope.clone();
                let d_term = validate_block_structure(
                    default_body,
                    &mut def_scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                if !d_term {
                    return Err(IrError::Deny(
                        "match default arm missing explicit exit".to_string(),
                    ));
                }
                terminated = true;
            }
        }
    }
    Ok(terminated)
}

fn validate_expr_structure(
    expr: &NativeExpr,
    scope: &BTreeSet<String>,
    flows: &[NativeFlow],
    flow_index: &BTreeMap<String, usize>,
    callees: &mut BTreeSet<String>,
    depth: usize,
    nodes: &mut usize,
) -> Result<(), IrError> {
    if depth > MAX_DEPTH {
        return Err(IrError::Deny("expr nesting depth limit exceeded".to_string()));
    }
    *nodes += 1;
    if *nodes > MAX_NODES {
        return Err(IrError::Deny("IR node limit exceeded".to_string()));
    }
    match expr {
        NativeExpr::IntLit { .. } => Ok(()),
        NativeExpr::Var { name } => {
            if !scope.contains(name) {
                return Err(IrError::Deny(format!("undefined variable: {}", name)));
            }
            Ok(())
        }
        NativeExpr::UnaryNeg { operand } => {
            validate_expr_structure(operand, scope, flows, flow_index, callees, depth + 1, nodes)
        }
        NativeExpr::BinOp { left, right, .. } => {
            validate_expr_structure(left, scope, flows, flow_index, callees, depth + 1, nodes)?;
            validate_expr_structure(right, scope, flows, flow_index, callees, depth + 1, nodes)
        }
        NativeExpr::CtSelect {
            cond,
            then_val,
            else_val,
        } => {
            validate_expr_structure(cond, scope, flows, flow_index, callees, depth + 1, nodes)?;
            validate_expr_structure(then_val, scope, flows, flow_index, callees, depth + 1, nodes)?;
            validate_expr_structure(else_val, scope, flows, flow_index, callees, depth + 1, nodes)
        }
        NativeExpr::Call { target, args } => {
            let Some(&idx) = flow_index.get(target) else {
                return Err(IrError::Deny(format!("unknown callee flow: {}", target)));
            };
            let callee = &flows[idx];
            if args.len() != callee.params.len() {
                return Err(IrError::Deny(format!(
                    "arity mismatch calling {}: expected {}, got {}",
                    target,
                    callee.params.len(),
                    args.len()
                )));
            }
            callees.insert(target.clone());
            for a in args {
                validate_expr_structure(a, scope, flows, flow_index, callees, depth + 1, nodes)?;
            }
            Ok(())
        }
        NativeExpr::CapMemOp { op, args } => {
            if args.len() != op.expected_arity() {
                return Err(IrError::Deny(format!("cap_mem_op {} arity mismatch", op.as_str())));
            }
            for a in args {
                validate_expr_structure(a, scope, flows, flow_index, callees, depth + 1, nodes)?;
            }
            Ok(())
        }
    }
}

fn eval_expr_taint(
    flow_name: &str,
    expr: &NativeExpr,
    taint_env: &BTreeMap<String, ExprTaint>,
    flows: &[NativeFlow],
    flow_index: &BTreeMap<String, usize>,
    flow_taint: &BTreeMap<String, FlowTaintInfo>,
) -> Result<ExprTaint, IrError> {
    match expr {
        NativeExpr::IntLit { .. } => Ok(ExprTaint {
            tainted: false,
            is_ct_verdict: false,
        }),
        NativeExpr::Var { name } => Ok(taint_env.get(name).copied().unwrap_or(ExprTaint {
            tainted: false,
            is_ct_verdict: false,
        })),
        NativeExpr::UnaryNeg { operand } => {
            let t = eval_expr_taint(flow_name, operand, taint_env, flows, flow_index, flow_taint)?;
            Ok(ExprTaint {
                tainted: t.tainted,
                is_ct_verdict: false,
            })
        }
        NativeExpr::BinOp { op, left, right } => {
            let lt = eval_expr_taint(flow_name, left, taint_env, flows, flow_index, flow_taint)?;
            let rt = eval_expr_taint(flow_name, right, taint_env, flows, flow_index, flow_taint)?;
            let tainted = lt.tainted || rt.tainted;
            let is_ct_verdict = matches!(op, BinOpKind::Eq | BinOpKind::Ne);
            Ok(ExprTaint {
                tainted,
                is_ct_verdict,
            })
        }
        NativeExpr::CtSelect {
            cond,
            then_val,
            else_val,
        } => {
            let ct = eval_expr_taint(flow_name, cond, taint_env, flows, flow_index, flow_taint)?;
            let tt =
                eval_expr_taint(flow_name, then_val, taint_env, flows, flow_index, flow_taint)?;
            let et =
                eval_expr_taint(flow_name, else_val, taint_env, flows, flow_index, flow_taint)?;
            Ok(ExprTaint {
                tainted: ct.tainted || tt.tainted || et.tainted,
                is_ct_verdict: false,
            })
        }
        NativeExpr::Call { target, args } => {
            let callee = &flows[flow_index[target]];
            let callee_sec_set: BTreeSet<&str> =
                callee.secret_params.iter().map(|s| s.as_str()).collect();
            let mut any_arg_tainted = false;
            for (pname, a) in callee.params.iter().zip(args.iter()) {
                let at = eval_expr_taint(flow_name, a, taint_env, flows, flow_index, flow_taint)?;
                if at.tainted {
                    any_arg_tainted = true;
                    if !callee_sec_set.contains(pname.as_str()) {
                        return Err(IrError::Deny(format!(
                            "flow {} passes secret-tainted argument to non-secret param {} of {}",
                            flow_name, pname, target
                        )));
                    }
                }
            }
            let cinfo = &flow_taint[target];
            Ok(ExprTaint {
                tainted: any_arg_tainted || cinfo.returns_tainted,
                is_ct_verdict: cinfo.returns_ct_verdict,
            })
        }
        NativeExpr::CapMemOp { op, args } => {
            let mut arg_taints = Vec::with_capacity(args.len());
            for a in args {
                arg_taints.push(eval_expr_taint(flow_name, a, taint_env, flows, flow_index, flow_taint)?);
            }
            // Slice 104: Explicitly forbid secret-dependent memory handles, address offsets, and sizes
            match op {
                CapMemOpKind::AllocSecret => {
                    if arg_taints.first().map(|t| t.tainted).unwrap_or(false) {
                        return Err(IrError::Deny(format!(
                            "flow {}: secret-dependent CapPtr allocation size is forbidden (constant-time address policy)",
                            flow_name
                        )));
                    }
                }
                CapMemOpKind::WriteI32 => {
                    if arg_taints.first().map(|t| t.tainted).unwrap_or(false)
                        || arg_taints.get(1).map(|t| t.tainted).unwrap_or(false)
                    {
                        return Err(IrError::Deny(format!(
                            "flow {}: secret-dependent CapPtr handle or memory address offset is forbidden in write_i32",
                            flow_name
                        )));
                    }
                }
                CapMemOpKind::ReadI32 => {
                    if arg_taints.first().map(|t| t.tainted).unwrap_or(false)
                        || arg_taints.get(1).map(|t| t.tainted).unwrap_or(false)
                    {
                        return Err(IrError::Deny(format!(
                            "flow {}: secret-dependent CapPtr handle or memory address offset is forbidden in read_i32",
                            flow_name
                        )));
                    }
                }
                CapMemOpKind::FreeErase => {
                    if arg_taints.first().map(|t| t.tainted).unwrap_or(false) {
                        return Err(IrError::Deny(format!(
                            "flow {}: secret-dependent CapPtr handle is forbidden in free_erase",
                            flow_name
                        )));
                    }
                }
            }
            let any_tainted = arg_taints.iter().any(|t| t.tainted);
            // SecretBuf reads are ALWAYS secret-tainted: cannot be returned raw or branched on!
            let is_secret_read = matches!(op, CapMemOpKind::ReadI32);
            Ok(ExprTaint {
                tainted: is_secret_read || any_tainted,
                is_ct_verdict: false,
            })
        }
    }
}

fn expr_uses_cap_mem_ops(expr: &NativeExpr) -> bool {
    match expr {
        NativeExpr::IntLit { .. } | NativeExpr::Var { .. } => false,
        NativeExpr::UnaryNeg { operand } => expr_uses_cap_mem_ops(operand),
        NativeExpr::BinOp { left, right, .. } => {
            expr_uses_cap_mem_ops(left) || expr_uses_cap_mem_ops(right)
        }
        NativeExpr::CtSelect { cond, then_val, else_val } => {
            expr_uses_cap_mem_ops(cond)
                || expr_uses_cap_mem_ops(then_val)
                || expr_uses_cap_mem_ops(else_val)
        }
        NativeExpr::Call { args, .. } => args.iter().any(expr_uses_cap_mem_ops),
        NativeExpr::CapMemOp { .. } => true,
    }
}

fn stmts_use_cap_mem_ops(stmts: &[NativeStmt]) -> bool {
    for s in stmts {
        match s {
            NativeStmt::Let { expr, .. } | NativeStmt::Return { expr } => {
                if expr_uses_cap_mem_ops(expr) {
                    return true;
                }
            }
            NativeStmt::If { cond, then_body, else_body } => {
                if expr_uses_cap_mem_ops(cond)
                    || stmts_use_cap_mem_ops(then_body)
                    || stmts_use_cap_mem_ops(else_body)
                {
                    return true;
                }
            }
            NativeStmt::Match { scrutinee, arms, default_body } => {
                if expr_uses_cap_mem_ops(scrutinee)
                    || arms.iter().any(|a| stmts_use_cap_mem_ops(&a.body))
                    || stmts_use_cap_mem_ops(default_body)
                {
                    return true;
                }
            }
        }
    }
    false
}

pub fn module_uses_cap_mem_ops(module: &NativeModule) -> bool {
    module.flows.iter().any(|f| stmts_use_cap_mem_ops(&f.body))
}

#[allow(clippy::too_many_arguments)]
fn validate_block_taint(
    flow_name: &str,
    stmts: &[NativeStmt],
    taint_env: &mut BTreeMap<String, ExprTaint>,
    secret_vars: &mut BTreeSet<String>,
    flows: &[NativeFlow],
    flow_index: &BTreeMap<String, usize>,
    flow_taint: &BTreeMap<String, FlowTaintInfo>,
    any_tainted_return: &mut bool,
    all_tainted_returns_ct_verdict: &mut bool,
) -> Result<(), IrError> {
    for stmt in stmts {
        match stmt {
            NativeStmt::Let { name, expr } => {
                let et =
                    eval_expr_taint(flow_name, expr, taint_env, flows, flow_index, flow_taint)?;
                taint_env.insert(name.clone(), et);
                if et.tainted {
                    secret_vars.insert(name.clone());
                }
            }
            NativeStmt::Return { expr } => {
                let rt =
                    eval_expr_taint(flow_name, expr, taint_env, flows, flow_index, flow_taint)?;
                if rt.tainted {
                    *any_tainted_return = true;
                    if !rt.is_ct_verdict {
                        *all_tainted_returns_ct_verdict = false;
                        return Err(IrError::Deny(format!(
                            "secret leak refused in flow {}: returning raw secret-tainted scalar without constant-time verdict comparison",
                            flow_name
                        )));
                    }
                }
            }
            NativeStmt::If {
                cond,
                then_body,
                else_body,
            } => {
                let ct =
                    eval_expr_taint(flow_name, cond, taint_env, flows, flow_index, flow_taint)?;
                if ct.tainted {
                    return Err(IrError::Deny(format!(
                        "constant-time violation in flow {}: secret-dependent if branch refused",
                        flow_name
                    )));
                }
                let mut then_env = taint_env.clone();
                validate_block_taint(
                    flow_name,
                    then_body,
                    &mut then_env,
                    secret_vars,
                    flows,
                    flow_index,
                    flow_taint,
                    any_tainted_return,
                    all_tainted_returns_ct_verdict,
                )?;
                let mut else_env = taint_env.clone();
                validate_block_taint(
                    flow_name,
                    else_body,
                    &mut else_env,
                    secret_vars,
                    flows,
                    flow_index,
                    flow_taint,
                    any_tainted_return,
                    all_tainted_returns_ct_verdict,
                )?;
            }
            NativeStmt::Match {
                scrutinee,
                arms,
                default_body,
            } => {
                let st = eval_expr_taint(
                    flow_name, scrutinee, taint_env, flows, flow_index, flow_taint,
                )?;
                if st.tainted {
                    return Err(IrError::Deny(format!(
                        "constant-time violation in flow {}: secret-dependent match scrutinee refused",
                        flow_name
                    )));
                }
                for arm in arms {
                    let mut arm_env = taint_env.clone();
                    validate_block_taint(
                        flow_name,
                        &arm.body,
                        &mut arm_env,
                        secret_vars,
                        flows,
                        flow_index,
                        flow_taint,
                        any_tainted_return,
                        all_tainted_returns_ct_verdict,
                    )?;
                }
                let mut def_env = taint_env.clone();
                validate_block_taint(
                    flow_name,
                    default_body,
                    &mut def_env,
                    secret_vars,
                    flows,
                    flow_index,
                    flow_taint,
                    any_tainted_return,
                    all_tainted_returns_ct_verdict,
                )?;
            }
        }
    }
    Ok(())
}

fn parse_opt_i32(v: &Value, field: &str) -> Result<Option<i32>, IrError> {
    match v.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(x) => {
            let n = x
                .as_i64()
                .ok_or_else(|| IrError::Deny(format!("CFG terminator field {} must be integer", field)))?;
            let iv = i32::try_from(n)
                .map_err(|_| IrError::Deny(format!("CFG terminator field {} out of i32 range", field)))?;
            Ok(Some(iv))
        }
    }
}

fn parse_gir_cfg_blocks(flow_name: &str, v: &Value) -> Result<Vec<GirCfgBlock>, IrError> {
    let arr = v.as_array().ok_or_else(|| {
        IrError::Deny(format!("flow {} gir_cfg_blocks must be an array", flow_name))
    })?;
    if arr.is_empty() || arr.len() > MAX_CFG_BLOCKS {
        return Err(IrError::Deny(format!(
            "flow {} gir_cfg_blocks length out of bounds: {}",
            flow_name,
            arr.len()
        )));
    }
    let mut blocks = Vec::with_capacity(arr.len());
    for b in arr {
        let id = req_i32(b, "id")?;
        let ops_arr = b.get("ops").and_then(|x| x.as_array()).ok_or_else(|| {
            IrError::Deny(format!("flow {} CFG block {} missing ops array", flow_name, id))
        })?;
        if ops_arr.len() > MAX_CFG_OPS_PER_BLOCK {
            return Err(IrError::Deny(format!(
                "flow {} CFG block {} ops count exceeds max {}",
                flow_name, id, MAX_CFG_OPS_PER_BLOCK
            )));
        }
        let mut ops = Vec::with_capacity(ops_arr.len());
        for op in ops_arr {
            let s = op.as_str().ok_or_else(|| {
                IrError::Deny(format!("flow {} CFG block {} has non-string op", flow_name, id))
            })?;
            ops.push(s.to_string());
        }
        let term = b.get("terminator").ok_or_else(|| {
            IrError::Deny(format!("flow {} CFG block {} missing terminator", flow_name, id))
        })?;
        let kind = req_str(term, "kind")?;
        let valid_kind = matches!(
            kind.as_str(),
            "return"
                | "withhold"
                | "deny"
                | "trap"
                | "budget_stop"
                | "thermal_stop"
                | "jump"
                | "branch"
                | "match"
                | "conditional_trap"
        );
        if !valid_kind {
            return Err(IrError::Deny(format!(
                "flow {} CFG block {} unsupported terminator kind: {}",
                flow_name, id, kind
            )));
        }
        let target = parse_opt_i32(term, "target")?;
        let then_target = parse_opt_i32(term, "then_target")?;
        let else_target = parse_opt_i32(term, "else_target")?;
        let mut targets = Vec::new();
        if let Some(t_arr) = term.get("targets").and_then(|x| x.as_array()) {
            for t in t_arr {
                let n = t.as_i64().and_then(|x| i32::try_from(x).ok()).ok_or_else(|| {
                    IrError::Deny(format!("flow {} CFG block {} targets must be i32", flow_name, id))
                })?;
                targets.push(n);
            }
        }
        let secret_condition = term
            .get("secret_condition")
            .and_then(|x| x.as_bool())
            .unwrap_or(false);
        blocks.push(GirCfgBlock {
            id,
            ops,
            terminator: GirCfgTerminator {
                kind,
                target,
                then_target,
                else_target,
                targets,
                secret_condition,
            },
        });
    }
    Ok(blocks)
}

fn hash_gir_cfg_blocks(h: &mut Sha256, blocks: &[GirCfgBlock]) {
    push_framed_str(h, "gir_cfg_blocks.v1");
    push_framed_u32(h, blocks.len() as u32);
    for b in blocks {
        push_framed_i32(h, b.id);
        push_framed_u32(h, b.ops.len() as u32);
        for op in &b.ops {
            push_framed_str(h, op);
        }
        push_framed_str(h, &b.terminator.kind);
        push_framed_i32(h, b.terminator.target.unwrap_or(-1));
        push_framed_i32(h, b.terminator.then_target.unwrap_or(-1));
        push_framed_i32(h, b.terminator.else_target.unwrap_or(-1));
        push_framed_u32(h, b.terminator.targets.len() as u32);
        for &t in &b.terminator.targets {
            push_framed_i32(h, t);
        }
        push_framed_u32(h, if b.terminator.secret_condition { 1 } else { 0 });
    }
}

fn cfg_successors(term: &GirCfgTerminator) -> Result<Vec<i32>, IrError> {
    match term.kind.as_str() {
        "jump" | "conditional_trap" => {
            let t = term.target.ok_or_else(|| {
                IrError::Deny(format!("CFG terminator {} missing target", term.kind))
            })?;
            Ok(vec![t])
        }
        "branch" => {
            let tt = term
                .then_target
                .ok_or_else(|| IrError::Deny("CFG branch missing then_target".to_string()))?;
            let et = term
                .else_target
                .ok_or_else(|| IrError::Deny("CFG branch missing else_target".to_string()))?;
            Ok(vec![tt, et])
        }
        "match" => {
            if term.targets.is_empty() {
                return Err(IrError::Deny("CFG match missing targets".to_string()));
            }
            Ok(term.targets.clone())
        }
        _ => Ok(Vec::new()),
    }
}

fn is_cfg_exit_kind(kind: &str) -> bool {
    matches!(
        kind,
        "return" | "withhold" | "deny" | "trap" | "budget_stop" | "thermal_stop"
    )
}

fn is_cfg_secret_op(op: &str) -> bool {
    matches!(op, "gir.secret_load" | "gir.secret_alloc" | "gir.secret_copy")
}

fn has_cycle_without_guard(
    start: i32,
    adj: &BTreeMap<i32, Vec<i32>>,
    guarded: &BTreeSet<i32>,
    color: &mut BTreeMap<i32, u8>,
) -> bool {
    if guarded.contains(&start) {
        return false;
    }
    match color.get(&start).copied().unwrap_or(0) {
        1 => return true,
        2 => return false,
        _ => {}
    }
    color.insert(start, 1);
    if let Some(succs) = adj.get(&start) {
        for &s in succs {
            if has_cycle_without_guard(s, adj, guarded, color) {
                return true;
            }
        }
    }
    color.insert(start, 2);
    false
}

fn validate_flow_cfg_guards(flow: &NativeFlow, taint: &FlowTaintInfo) -> Result<(), IrError> {
    if flow.gir_cfg_blocks.is_empty() {
        return Err(IrError::Deny(format!(
            "flow {} has empty gir_cfg_blocks",
            flow.name
        )));
    }
    let mut block_map: BTreeMap<i32, &GirCfgBlock> = BTreeMap::new();
    for b in &flow.gir_cfg_blocks {
        if block_map.insert(b.id, b).is_some() {
            return Err(IrError::Deny(format!(
                "flow {} has duplicate CFG block id {}",
                flow.name, b.id
            )));
        }
    }
    let entry_id = flow.gir_cfg_blocks[0].id;
    let mut adj: BTreeMap<i32, Vec<i32>> = BTreeMap::new();
    for b in &flow.gir_cfg_blocks {
        let succs = cfg_successors(&b.terminator)?;
        for &s in &succs {
            if !block_map.contains_key(&s) {
                return Err(IrError::Deny(format!(
                    "flow {} CFG block {} targets missing block {}",
                    flow.name, b.id, s
                )));
            }
        }
        adj.insert(b.id, succs);
    }

    // BFS reachability from entry block.
    let mut reachable: BTreeSet<i32> = BTreeSet::new();
    let mut queue: Vec<i32> = vec![entry_id];
    reachable.insert(entry_id);
    while let Some(cur) = queue.pop() {
        if let Some(succs) = adj.get(&cur) {
            for &s in succs {
                if reachable.insert(s) {
                    queue.push(s);
                }
            }
        }
    }

    // 1. Entry block must execute both gir.fuel_check and gir.thermal_check.
    let entry_blk = block_map[&entry_id];
    if !entry_blk.ops.iter().any(|op| op == "gir.fuel_check") {
        return Err(IrError::Deny(format!(
            "flow {} entry CFG block {} missing gir.fuel_check",
            flow.name, entry_id
        )));
    }
    if !entry_blk.ops.iter().any(|op| op == "gir.thermal_check") {
        return Err(IrError::Deny(format!(
            "flow {} entry CFG block {} missing gir.thermal_check",
            flow.name, entry_id
        )));
    }

    // 2. Collect guard sets and check constant-time secret branches on reachable blocks.
    let mut fuel_blocks: BTreeSet<i32> = BTreeSet::new();
    let mut thermal_blocks: BTreeSet<i32> = BTreeSet::new();
    let mut any_cfg_secret_op = false;
    for &bid in &reachable {
        let b = block_map[&bid];
        if b.ops.iter().any(|op| op == "gir.fuel_check") {
            fuel_blocks.insert(bid);
        }
        if b.ops.iter().any(|op| op == "gir.thermal_check") {
            thermal_blocks.insert(bid);
        }
        if b.ops.iter().any(|op| is_cfg_secret_op(op)) {
            any_cfg_secret_op = true;
        }
        if b.terminator.secret_condition {
            return Err(IrError::Deny(format!(
                "flow {} CFG block {} has secret-dependent branch/trap refused",
                flow.name, bid
            )));
        }
    }

    // 3. Every reachable loop cycle must contain gir.fuel_check and gir.thermal_check.
    let mut fuel_color: BTreeMap<i32, u8> = BTreeMap::new();
    for &bid in &reachable {
        if has_cycle_without_guard(bid, &adj, &fuel_blocks, &mut fuel_color) {
            return Err(IrError::Deny(format!(
                "flow {} contains reachable loop cycle without gir.fuel_check",
                flow.name
            )));
        }
    }
    let mut thermal_color: BTreeMap<i32, u8> = BTreeMap::new();
    for &bid in &reachable {
        if has_cycle_without_guard(bid, &adj, &thermal_blocks, &mut thermal_color) {
            return Err(IrError::Deny(format!(
                "flow {} contains reachable loop cycle without gir.thermal_check",
                flow.name
            )));
        }
    }

    // 4. All-exit secret erasure (gir.scrub) with reload-after-scrub refusal.
    if taint.has_secrets || any_cfg_secret_op {
        let mut visited: BTreeSet<(i32, bool)> = BTreeSet::new();
        let mut worklist: Vec<(i32, bool)> = vec![(entry_id, taint.has_secrets)];
        visited.insert((entry_id, taint.has_secrets));
        while let Some((bid, mut unscrubbed)) = worklist.pop() {
            let b = block_map[&bid];
            for op in &b.ops {
                if is_cfg_secret_op(op) {
                    unscrubbed = true;
                } else if op == "gir.scrub" {
                    unscrubbed = false;
                }
            }
            if is_cfg_exit_kind(&b.terminator.kind) || b.terminator.kind == "conditional_trap" {
                if unscrubbed {
                    return Err(IrError::Deny(format!(
                        "flow {} reachable exit CFG block {} ({}) lacks gir.scrub secret erasure",
                        flow.name, bid, b.terminator.kind
                    )));
                }
            }
            if let Some(succs) = adj.get(&bid) {
                for &s in succs {
                    if visited.insert((s, unscrubbed)) {
                        worklist.push((s, unscrubbed));
                    }
                }
            }
        }
    }

    Ok(())
}
