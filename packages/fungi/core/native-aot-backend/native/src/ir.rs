#![forbid(unsafe_code)]

use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_FLOWS: usize = 64;
pub const MAX_PARAMS: usize = 4;
pub const MAX_DEPTH: usize = 64;
pub const MAX_NODES: usize = 1024;
pub const MAX_FUEL: i64 = 0x3fff_ffff;

#[derive(Debug, Clone)]
pub struct NativeModule {
    pub schema: String,
    pub gir_v2_hash: String,
    pub flows: Vec<NativeFlow>,
}

#[derive(Debug, Clone)]
pub struct NativeFlow {
    pub name: String,
    pub params: Vec<String>,
    pub body: Vec<NativeStmt>,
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
    Call {
        target: String,
        args: Vec<NativeExpr>,
    },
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

fn req_str(v: &Value, field: &str) -> Result<String, String> {
    v.get(field)
        .and_then(|x| x.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| format!("missing or non-string field: {}", field))
}

fn req_i32(v: &Value, field: &str) -> Result<i32, String> {
    let n = v
        .get(field)
        .and_then(|x| x.as_i64())
        .ok_or_else(|| format!("missing or non-int field: {}", field))?;
    i32::try_from(n).map_err(|_| format!("i32 out of range for {}: {}", field, n))
}

fn req_array<'a>(v: &'a Value, field: &str) -> Result<&'a Vec<Value>, String> {
    v.get(field)
        .and_then(|x| x.as_array())
        .ok_or_else(|| format!("missing or non-array field: {}", field))
}

pub fn parse_module(v: &Value) -> Result<NativeModule, String> {
    let schema = req_str(v, "schema")?;
    let gir_v2_hash = req_str(v, "gir_v2_hash")?;
    let flows_arr = req_array(v, "flows")?;
    let mut flows = Vec::with_capacity(flows_arr.len());
    for f in flows_arr {
        let name = req_str(f, "name")?;
        let params_arr = req_array(f, "params")?;
        let mut params = Vec::with_capacity(params_arr.len());
        for p in params_arr {
            let s = p.as_str().ok_or_else(|| "param name must be string".to_string())?;
            params.push(s.to_string());
        }
        let body = parse_block(req_array(f, "body")?)?;
        flows.push(NativeFlow { name, params, body });
    }
    Ok(NativeModule {
        schema,
        gir_v2_hash,
        flows,
    })
}

fn parse_block(arr: &[Value]) -> Result<Vec<NativeStmt>, String> {
    let mut out = Vec::with_capacity(arr.len());
    for s in arr {
        out.push(parse_stmt(s)?);
    }
    Ok(out)
}

fn parse_stmt(v: &Value) -> Result<NativeStmt, String> {
    let kind = req_str(v, "kind")?;
    match kind.as_str() {
        "let" => Ok(NativeStmt::Let {
            name: req_str(v, "name")?,
            expr: parse_expr(v.get("expr").ok_or_else(|| "let missing expr".to_string())?)?,
        }),
        "return" => Ok(NativeStmt::Return {
            expr: parse_expr(v.get("expr").ok_or_else(|| "return missing expr".to_string())?)?,
        }),
        "if" => Ok(NativeStmt::If {
            cond: parse_expr(v.get("cond").ok_or_else(|| "if missing cond".to_string())?)?,
            then_body: parse_block(req_array(v, "then_body")?)?,
            else_body: parse_block(req_array(v, "else_body")?)?,
        }),
        "match" => {
            let scrutinee = parse_expr(
                v.get("scrutinee")
                    .ok_or_else(|| "match missing scrutinee".to_string())?,
            )?;
            let arms_arr = req_array(v, "arms")?;
            let mut arms = Vec::with_capacity(arms_arr.len());
            for a in arms_arr {
                arms.push(NativeMatchArm {
                    value: req_i32(a, "value")?,
                    body: parse_block(req_array(a, "body")?)?,
                });
            }
            let default_body = parse_block(req_array(v, "default_body")?)?;
            Ok(NativeStmt::Match {
                scrutinee,
                arms,
                default_body,
            })
        }
        other => Err(format!("unsupported stmt kind: {}", other)),
    }
}

fn parse_expr(v: &Value) -> Result<NativeExpr, String> {
    let kind = req_str(v, "kind")?;
    match kind.as_str() {
        "int_lit" => Ok(NativeExpr::IntLit {
            value: req_i32(v, "value")?,
        }),
        "var" => Ok(NativeExpr::Var {
            name: req_str(v, "name")?,
        }),
        "unary_neg" => Ok(NativeExpr::UnaryNeg {
            operand: Box::new(parse_expr(
                v.get("operand")
                    .ok_or_else(|| "unary_neg missing operand".to_string())?,
            )?),
        }),
        "bin_op" => {
            let op_s = req_str(v, "op")?;
            let op = match op_s.as_str() {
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
                other => return Err(format!("unsupported bin_op: {}", other)),
            };
            Ok(NativeExpr::BinOp {
                op,
                left: Box::new(parse_expr(
                    v.get("left").ok_or_else(|| "bin_op missing left".to_string())?,
                )?),
                right: Box::new(parse_expr(
                    v.get("right")
                        .ok_or_else(|| "bin_op missing right".to_string())?,
                )?),
            })
        }
        "call" => {
            let target = req_str(v, "target")?;
            let args_arr = req_array(v, "args")?;
            let mut args = Vec::with_capacity(args_arr.len());
            for a in args_arr {
                args.push(parse_expr(a)?);
            }
            Ok(NativeExpr::Call { target, args })
        }
        other => Err(format!("unsupported expr kind: {}", other)),
    }
}

pub fn validate_module(module: &NativeModule) -> Result<BTreeMap<String, usize>, String> {
    if module.schema != "galerina.native-subset-ir.v1" {
        return Err(format!("unsupported IR schema: {}", module.schema));
    }
    if module.gir_v2_hash.is_empty() || module.gir_v2_hash.len() > 128 {
        return Err("missing or invalid gir_v2_hash".to_string());
    }
    if module.flows.is_empty() || module.flows.len() > MAX_FLOWS {
        return Err(format!("flow count out of bounds: {}", module.flows.len()));
    }

    let mut flow_index = BTreeMap::new();
    for (idx, flow) in module.flows.iter().enumerate() {
        if flow.name.is_empty() || flow.name.len() > 128 {
            return Err("invalid flow name".to_string());
        }
        if flow_index.insert(flow.name.clone(), idx).is_some() {
            return Err(format!("duplicate flow name: {}", flow.name));
        }
        if flow.params.len() > MAX_PARAMS {
            return Err(format!(
                "flow {} has {} params (max {})",
                flow.name,
                flow.params.len(),
                MAX_PARAMS
            ));
        }
        let mut seen_params = BTreeSet::new();
        for p in &flow.params {
            if p.is_empty() || !seen_params.insert(p.clone()) {
                return Err(format!("invalid or duplicate param {} in {}", p, flow.name));
            }
        }
    }

    let mut edges: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for flow in &module.flows {
        let mut scope: BTreeSet<String> = flow.params.iter().cloned().collect();
        let mut nodes = 0usize;
        let mut callees = BTreeSet::new();
        let terminates = validate_block(
            &flow.body,
            &mut scope,
            &module.flows,
            &flow_index,
            &mut callees,
            0,
            &mut nodes,
        )?;
        if !terminates {
            return Err(format!("flow {} does not terminate on all paths", flow.name));
        }
        edges.insert(flow.name.clone(), callees);
    }

    let mut state: BTreeMap<String, u8> = BTreeMap::new();
    for flow in &module.flows {
        check_acyclic(&flow.name, &edges, &mut state)?;
    }

    Ok(flow_index)
}

fn check_acyclic(
    name: &str,
    edges: &BTreeMap<String, BTreeSet<String>>,
    state: &mut BTreeMap<String, u8>,
) -> Result<(), String> {
    match state.get(name).copied().unwrap_or(0) {
        1 => return Err(format!("recursive call cycle involving {}", name)),
        2 => return Ok(()),
        _ => {}
    }
    state.insert(name.to_string(), 1);
    if let Some(callees) = edges.get(name) {
        for callee in callees {
            check_acyclic(callee, edges, state)?;
        }
    }
    state.insert(name.to_string(), 2);
    Ok(())
}

fn validate_block(
    stmts: &[NativeStmt],
    scope: &mut BTreeSet<String>,
    flows: &[NativeFlow],
    flow_index: &BTreeMap<String, usize>,
    callees: &mut BTreeSet<String>,
    depth: usize,
    nodes: &mut usize,
) -> Result<bool, String> {
    if depth > MAX_DEPTH {
        return Err("nesting depth limit exceeded".to_string());
    }
    if stmts.is_empty() {
        return Err("empty block without explicit exit".to_string());
    }
    let mut terminated = false;
    for stmt in stmts {
        if terminated {
            return Err("unreachable statement after explicit exit".to_string());
        }
        *nodes += 1;
        if *nodes > MAX_NODES {
            return Err("IR node limit exceeded".to_string());
        }
        match stmt {
            NativeStmt::Let { name, expr } => {
                if name.is_empty() {
                    return Err("empty let binding name".to_string());
                }
                validate_expr(expr, scope, flows, flow_index, callees, depth + 1, nodes)?;
                scope.insert(name.clone());
            }
            NativeStmt::Return { expr } => {
                validate_expr(expr, scope, flows, flow_index, callees, depth + 1, nodes)?;
                terminated = true;
            }
            NativeStmt::If {
                cond,
                then_body,
                else_body,
            } => {
                validate_expr(cond, scope, flows, flow_index, callees, depth + 1, nodes)?;
                let mut then_scope = scope.clone();
                let mut else_scope = scope.clone();
                let t_term = validate_block(
                    then_body,
                    &mut then_scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                let e_term = validate_block(
                    else_body,
                    &mut else_scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                if !t_term || !e_term {
                    return Err("if statement requires explicit exit on both branches".to_string());
                }
                terminated = true;
            }
            NativeStmt::Match {
                scrutinee,
                arms,
                default_body,
            } => {
                validate_expr(scrutinee, scope, flows, flow_index, callees, depth + 1, nodes)?;
                for arm in arms {
                    let mut arm_scope = scope.clone();
                    let a_term = validate_block(
                        &arm.body,
                        &mut arm_scope,
                        flows,
                        flow_index,
                        callees,
                        depth + 1,
                        nodes,
                    )?;
                    if !a_term {
                        return Err("match arm requires explicit exit".to_string());
                    }
                }
                let mut def_scope = scope.clone();
                let d_term = validate_block(
                    default_body,
                    &mut def_scope,
                    flows,
                    flow_index,
                    callees,
                    depth + 1,
                    nodes,
                )?;
                if !d_term {
                    return Err("match default arm requires explicit exit".to_string());
                }
                terminated = true;
            }
        }
    }
    Ok(terminated)
}

fn validate_expr(
    expr: &NativeExpr,
    scope: &BTreeSet<String>,
    flows: &[NativeFlow],
    flow_index: &BTreeMap<String, usize>,
    callees: &mut BTreeSet<String>,
    depth: usize,
    nodes: &mut usize,
) -> Result<(), String> {
    if depth > MAX_DEPTH {
        return Err("expression depth limit exceeded".to_string());
    }
    *nodes += 1;
    if *nodes > MAX_NODES {
        return Err("IR node limit exceeded".to_string());
    }
    match expr {
        NativeExpr::IntLit { .. } => Ok(()),
        NativeExpr::Var { name } => {
            if !scope.contains(name) {
                return Err(format!("undefined variable: {}", name));
            }
            Ok(())
        }
        NativeExpr::UnaryNeg { operand } => {
            validate_expr(operand, scope, flows, flow_index, callees, depth + 1, nodes)
        }
        NativeExpr::BinOp { left, right, .. } => {
            validate_expr(left, scope, flows, flow_index, callees, depth + 1, nodes)?;
            validate_expr(right, scope, flows, flow_index, callees, depth + 1, nodes)
        }
        NativeExpr::Call { target, args } => {
            let Some(&idx) = flow_index.get(target) else {
                return Err(format!("unknown callee flow: {}", target));
            };
            let callee = &flows[idx];
            if args.len() != callee.params.len() {
                return Err(format!(
                    "call to {} expected {} args, got {}",
                    target,
                    callee.params.len(),
                    args.len()
                ));
            }
            callees.insert(target.clone());
            for a in args {
                validate_expr(a, scope, flows, flow_index, callees, depth + 1, nodes)?;
            }
            Ok(())
        }
    }
}
