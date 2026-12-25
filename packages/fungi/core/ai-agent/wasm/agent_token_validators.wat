(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; TS-freeze exception (owner-approved 2026-12-19): trap-reason register for fail-closed i32 overflow
  (global $__fungi_trap_reason (mut i32) (i32.const 0))
  (func $__fungi_trap_reason_get (result i32) (global.get $__fungi_trap_reason))
  (export "__fungi_trap_reason_get" (func $__fungi_trap_reason_get))
  (func $__fungi_trap_reason_clear (global.set $__fungi_trap_reason (i32.const 0)))
  (export "__fungi_trap_reason_clear" (func $__fungi_trap_reason_clear))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_add_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $r)) (i32.xor (local.get $b) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 1)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $b)) (i32.xor (local.get $a) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 2)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i64)
    (local.set $r (i64.mul (i64.extend_i32_s (local.get $a)) (i64.extend_i32_s (local.get $b))))
    ;; overflow iff the exact i64 product leaves [-2^31, 2^31-1]
    (if (i32.or (i64.lt_s (local.get $r) (i64.const -2147483648)) (i64.gt_s (local.get $r) (i64.const 2147483647))) (then (global.set $__fungi_trap_reason (i32.const 3)) unreachable))
    (i32.wrap_i64 (local.get $r)))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_slice_in_bounds_k3 (param $base i32) (param $len i32) (param $index i32) (param $elem_bytes i32) (result i32)
    ;; K3 bounded slice check: +1 ALLOW (proven aligned & in linear memory), 0 UNKNOWN (unsupported elem width), -1 DENY
    (if (i32.and (i32.ne (local.get $elem_bytes) (i32.const 1)) (i32.and (i32.ne (local.get $elem_bytes) (i32.const 4)) (i32.ne (local.get $elem_bytes) (i32.const 8)))) (then (return (i32.const 0))))
    (if (i32.lt_s (local.get $base) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $len) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $index) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.ge_s (local.get $index) (local.get $len)) (then (return (i32.const -1))))
    (if (i32.ne (i32.and (local.get $base) (i32.sub (local.get $elem_bytes) (i32.const 1))) (i32.const 0)) (then (return (i32.const -1))))
    (if (i64.gt_u
      (i64.add (i64.extend_i32_u (local.get $base)) (i64.mul (i64.extend_i32_u (local.get $len)) (i64.extend_i32_u (local.get $elem_bytes))))
      (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16)))
      (then (return (i32.const -1))))
    (i32.const 1))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_slice_read_u8 (param $base i32) (param $len i32) (param $index i32) (result i32)
    ;; Fail-closed bounded u8 read from exported linear memory (exact i64 range check)
    (if (i32.lt_s (local.get $base) (i32.const 0)) (then unreachable))
    (if (i32.lt_s (local.get $len) (i32.const 0)) (then unreachable))
    (if (i32.lt_s (local.get $index) (i32.const 0)) (then unreachable))
    (if (i32.ge_s (local.get $index) (local.get $len)) (then unreachable))
    (if (i64.gt_u
      (i64.add (i64.extend_i32_u (local.get $base)) (i64.extend_i32_u (local.get $len)))
      (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16)))
      (then unreachable))
    (i32.load8_u (i32.add (local.get $base) (local.get $index))))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "conditionVerdictK3" (func $conditionVerdictK3))

  ;; pure flow: combineAllOk
  (func $combineAllOk (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "combineAllOk" (func $combineAllOk))

  ;; pure flow: incBounded
  (func $incBounded (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "incBounded" (func $incBounded))

  ;; pure flow: sliceReadableK3
  (func $sliceReadableK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "sliceReadableK3" (func $sliceReadableK3))

  ;; pure flow: isUpperByte
  (func $isUpperByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 90))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isUpperByte" (func $isUpperByte))

  ;; pure flow: isLowerByte
  (func $isLowerByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 122))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isLowerByte" (func $isLowerByte))

  ;; pure flow: isDigitByte
  (func $isDigitByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDigitByte" (func $isDigitByte))

  ;; pure flow: isLowerOrDigitOrUnderscoreByte
  (func $isLowerOrDigitOrUnderscoreByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLowerByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerOrDigitOrUnderscoreByte" (func $isLowerOrDigitOrUnderscoreByte))

  ;; pure flow: isTypeNameRestByte
  (func $isTypeNameRestByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isUpperByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isLowerOrDigitOrUnderscoreByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isTypeNameRestByte" (func $isTypeNameRestByte))

  ;; pure flow: isLowerHexByte
  (func $isLowerHexByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isLowerHexByte" (func $isLowerHexByte))

  ;; pure flow: byteAtIs
  (func $byteAtIs (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "byteAtIs" (func $byteAtIs))

  ;; pure flow: typeNameStep
  (func $typeNameStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (call $isUpperByte (local.get $p2)))
      )
    )
    (call $isTypeNameRestByte (local.get $p2))
  )
  (export "typeNameStep" (func $typeNameStep))

  ;; pure flow: isAgentTypeNameK3
  (func $isAgentTypeNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $typeNameStep (local.get $ok) (local.get $i) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAgentTypeNameK3" (func $isAgentTypeNameK3))

  ;; pure flow: toolStateSegLen
  (func $toolStateSegLen (param $p0 i32) (result i32)
    (local $dots i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $dots (i32.div_s (local.get $p0) (i32.const 64)))
    (call $fungi_checked_sub_i32 (local.get $p0) (call $fungi_checked_mul_i32 (local.get $dots) (i32.const 64)))
  )
  (export "toolStateSegLen" (func $toolStateSegLen))

  ;; pure flow: toolStateDots
  (func $toolStateDots (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const 4))
      )
    )
    (i32.div_s (local.get $p0) (i32.const 64))
  )
  (export "toolStateDots" (func $toolStateDots))

  ;; pure flow: toolDotStep
  (func $toolDotStep (param $p0 i32) (result i32)
    (local $dots i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $toolStateSegLen (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (call $toolStateDots (local.get $p0)) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $dots (call $toolStateDots (local.get $p0)))
    (if (i32.le_s (local.get $dots) (i32.const 0))
      (then
        (return (i32.const 64))
      )
    )
    (if (i32.eq (local.get $dots) (i32.const 1))
      (then
        (return (i32.const 128))
      )
    )
    (if (i32.eq (local.get $dots) (i32.const 2))
      (then
        (return (i32.const 192))
      )
    )
    (i32.const -1)
  )
  (export "toolDotStep" (func $toolDotStep))

  ;; pure flow: toolCharStep
  (func $toolCharStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $toolStateSegLen (local.get $p0)) (i32.const 0))
      (then
        (return (call $toolCharStart (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (call $isLowerOrDigitOrUnderscoreByte (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (call $toolStateSegLen (local.get $p0)) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "toolCharStep" (func $toolCharStep))

  ;; pure flow: toolCharStart
  (func $toolCharStart (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isLowerByte (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "toolCharStart" (func $toolCharStart))

  ;; pure flow: toolNameStep
  (func $toolNameStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 46))
      (then
        (return (call $toolDotStep (local.get $p0)))
      )
    )
    (call $toolCharStep (local.get $p0) (local.get $p1))
  )
  (export "toolNameStep" (func $toolNameStep))

  ;; pure flow: isAgentToolNameK3
  (func $isAgentToolNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 131))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $state (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $state (call $toolNameStep (local.get $state) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.lt_s (local.get $state) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $toolStateSegLen (local.get $state)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isAgentToolNameK3" (func $isAgentToolNameK3))

  ;; pure flow: digestHexStep
  (func $digestHexStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $combineAllOk (local.get $p0) (call $isLowerHexByte (local.get $p1)))
  )
  (export "digestHexStep" (func $digestHexStep))

  ;; pure flow: isSha256DigestK3
  (func $isSha256DigestK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $prefix i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 71))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $prefix (i32.const 1))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115))))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 104))))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 97))))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 50))))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 53))))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 54))))
    (local.set $prefix (call $combineAllOk (local.get $prefix) (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 58))))
    (if (i32.eq (local.get $prefix) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 7))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $digestHexStep (local.get $ok) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSha256DigestK3" (func $isSha256DigestK3))

  ;; pure flow: wildcardByte
  (func $wildcardByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 42))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 63))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "wildcardByte" (func $wildcardByte))

  ;; pure flow: markHit
  (func $markHit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markHit" (func $markHit))

  ;; pure flow: chunkHasWildcardK3
  (func $chunkHasWildcardK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $found i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $found (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $markHit (local.get $found) (call $wildcardByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "chunkHasWildcardK3" (func $chunkHasWildcardK3))

  ;; pure flow: scopeControlByte
  (func $scopeControlByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 31))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 127))
      (then
        (return (i32.const 1))
      )
    )
    (call $wildcardByte (local.get $p0))
  )
  (export "scopeControlByte" (func $scopeControlByte))

  ;; pure flow: chunkHasScopeControlK3
  (func $chunkHasScopeControlK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $found i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $found (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $markHit (local.get $found) (call $scopeControlByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "chunkHasScopeControlK3" (func $chunkHasScopeControlK3))

  ;; pure flow: schemeStepFrom0
  (func $schemeStepFrom0 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "schemeStepFrom0" (func $schemeStepFrom0))

  ;; pure flow: schemeStepFrom1
  (func $schemeStepFrom1 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "schemeStepFrom1" (func $schemeStepFrom1))

  ;; pure flow: schemeStepFrom2
  (func $schemeStepFrom2 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "schemeStepFrom2" (func $schemeStepFrom2))

  ;; pure flow: schemeStep
  (func $schemeStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (call $schemeStepFrom0 (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $schemeStepFrom1 (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $schemeStepFrom2 (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "schemeStep" (func $schemeStep))

  ;; pure flow: scanSchemeChunk
  (func $scanSchemeChunk (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $s i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 3))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $s (local.get $p2))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $s (call $schemeStep (local.get $s) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (local.get $s)
  )
  (export "scanSchemeChunk" (func $scanSchemeChunk))

  ;; pure flow: scopeStartsAbsoluteK3
  (func $scopeStartsAbsoluteK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isUpperByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "scopeStartsAbsoluteK3" (func $scopeStartsAbsoluteK3))

  ;; pure flow: isDotDotSegmentK3
  (func $isDotDotSegmentK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isDotDotSegmentK3" (func $isDotDotSegmentK3))

  ;; pure flow: isJsRegexWhitespaceUnit
  (func $isJsRegexWhitespaceUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 160))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5760))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 8192))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 8202))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8239))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8287))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12288))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 65279))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isJsRegexWhitespaceUnit" (func $isJsRegexWhitespaceUnit))

  ;; pure flow: isRegexDotExcludedUnit
  (func $isRegexDotExcludedUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isRegexDotExcludedUnit" (func $isRegexDotExcludedUnit))

  ;; pure flow: isQuoteUnit
  (func $isQuoteUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isQuoteUnit" (func $isQuoteUnit))

  ;; pure flow: isSlashUnit
  (func $isSlashUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSlashUnit" (func $isSlashUnit))

  ;; pure flow: timeUnitFactor
  (func $timeUnitFactor (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 115)) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115)) (i32.const 1))
      (then
        (return (i32.const 1000))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 1))
      (then
        (return (i32.const 60000))
      )
    )
    (i32.const 0)
  )
  (export "timeUnitFactor" (func $timeUnitFactor))

  ;; pure flow: sizeUnitFactor
  (func $sizeUnitFactor (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 98)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 107)) (i32.const 1))
      (then
        (return (i32.const 1024))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 1))
      (then
        (return (i32.const 1048576))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 103)) (i32.const 1))
      (then
        (return (i32.const 1073741824))
      )
    )
    (i32.const 0)
  )
  (export "sizeUnitFactor" (func $sizeUnitFactor))

  ;; pure flow: quantityUnitFactor
  (func $quantityUnitFactor (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (call $emptyUnitFactor (local.get $p0)))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $timeUnitFactor (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $sizeUnitFactor (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const 0)
  )
  (export "quantityUnitFactor" (func $quantityUnitFactor))

  ;; pure flow: emptyUnitFactor
  (func $emptyUnitFactor (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "emptyUnitFactor" (func $emptyUnitFactor))

  ;; pure flow: isFailGroupAt
  (func $isFailGroupAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isFailGroupAt" (func $isFailGroupAt))

  ;; pure flow: isReturnTypedErrorAt
  (func $isReturnTypedErrorAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 18))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isReturnTypedErrorAt" (func $isReturnTypedErrorAt))

  ;; pure flow: isCancelDependentsAt
  (func $isCancelDependentsAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 17))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCancelDependentsAt" (func $isCancelDependentsAt))

  ;; pure flow: isContinueWithWarningAt
  (func $isContinueWithWarningAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 21))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 18) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 19) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 20) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isContinueWithWarningAt" (func $isContinueWithWarningAt))

  ;; pure flow: failureBehaviourCode
  (func $failureBehaviourCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isFailGroupAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isReturnTypedErrorAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isCancelDependentsAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isContinueWithWarningAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "failureBehaviourCode" (func $failureBehaviourCode))

  ;; pure flow: isReadClassAt
  (func $isReadClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isReadClassAt" (func $isReadClassAt))

  ;; pure flow: isWriteClassAt
  (func $isWriteClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isWriteClassAt" (func $isWriteClassAt))

  ;; pure flow: isToolClassAt
  (func $isToolClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isToolClassAt" (func $isToolClassAt))

  ;; pure flow: isPackageClassAt
  (func $isPackageClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 107)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isPackageClassAt" (func $isPackageClassAt))

  ;; pure flow: isDeployClassAt
  (func $isDeployClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDeployClassAt" (func $isDeployClassAt))

  ;; pure flow: capabilityClassCode
  (func $capabilityClassCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isReadClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isWriteClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isToolClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isPackageClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isDeployClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const -1)
  )
  (export "capabilityClassCode" (func $capabilityClassCode))

  ;; pure flow: isInternalClassAt
  (func $isInternalClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isInternalClassAt" (func $isInternalClassAt))

  ;; pure flow: isConfidentialClassAt
  (func $isConfidentialClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isConfidentialClassAt" (func $isConfidentialClassAt))

  ;; pure flow: isSecretClassAt
  (func $isSecretClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isSecretClassAt" (func $isSecretClassAt))

  ;; pure flow: dataClassificationRank
  (func $dataClassificationRank (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isPublicClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isInternalClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isConfidentialClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isSecretClassAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "dataClassificationRank" (func $dataClassificationRank))

  ;; pure flow: isPublicClassAt
  (func $isPublicClassAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 98)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isPublicClassAt" (func $isPublicClassAt))

  ;; pure flow: isQuarantinedAt
  (func $isQuarantinedAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 113)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isQuarantinedAt" (func $isQuarantinedAt))

  ;; pure flow: isReviewedAt
  (func $isReviewedAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 118)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isReviewedAt" (func $isReviewedAt))

  ;; pure flow: isReleasedAt
  (func $isReleasedAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isReleasedAt" (func $isReleasedAt))

  ;; pure flow: isRejectedAt
  (func $isRejectedAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 106)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isRejectedAt" (func $isRejectedAt))

  ;; pure flow: quarantineStateCode
  (func $quarantineStateCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isQuarantinedAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isReviewedAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isReleasedAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isRejectedAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "quarantineStateCode" (func $quarantineStateCode))

  ;; pure flow: isAllowAt
  (func $isAllowAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isAllowAt" (func $isAllowAt))

  ;; pure flow: isDenyAt
  (func $isDenyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDenyAt" (func $isDenyAt))

  ;; pure flow: decisionCode
  (func $decisionCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isAllowAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDenyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "decisionCode" (func $decisionCode))

  ;; pure flow: isDropAt
  (func $isDropAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDropAt" (func $isDropAt))

  ;; pure flow: isReviewAt
  (func $isReviewAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 118)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isReviewAt" (func $isReviewAt))

  ;; pure flow: isIncludeWithWarningAt
  (func $isIncludeWithWarningAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 20))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 18) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 19) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isIncludeWithWarningAt" (func $isIncludeWithWarningAt))

  ;; pure flow: lowConfidenceActionCode
  (func $lowConfidenceActionCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDropAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isReviewAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isIncludeWithWarningAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "lowConfidenceActionCode" (func $lowConfidenceActionCode))

  ;; pure flow: isLowSevAt
  (func $isLowSevAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 76)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isLowSevAt" (func $isLowSevAt))

  ;; pure flow: isMediumSevAt
  (func $isMediumSevAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 77)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMediumSevAt" (func $isMediumSevAt))

  ;; pure flow: isHighSevAt
  (func $isHighSevAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 72)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isHighSevAt" (func $isHighSevAt))

  ;; pure flow: isCriticalSevAt
  (func $isCriticalSevAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 67)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCriticalSevAt" (func $isCriticalSevAt))

  ;; pure flow: severityCode
  (func $severityCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isLowSevAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isMediumSevAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isHighSevAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isCriticalSevAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "severityCode" (func $severityCode))

  ;; pure flow: isPassedAt
  (func $isPassedAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isPassedAt" (func $isPassedAt))

  ;; pure flow: isFailedAt
  (func $isFailedAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isFailedAt" (func $isFailedAt))

  ;; pure flow: isCanceledAt
  (func $isCanceledAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCanceledAt" (func $isCanceledAt))

  ;; pure flow: isTimeoutAt
  (func $isTimeoutAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isTimeoutAt" (func $isTimeoutAt))

  ;; pure flow: runStatusCode
  (func $runStatusCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isPassedAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isFailedAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isCanceledAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isTimeoutAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "runStatusCode" (func $runStatusCode))

  ;; pure flow: isNetDenyAt
  (func $isNetDenyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isNetDenyAt" (func $isNetDenyAt))

  ;; pure flow: isAllowlistAt
  (func $isAllowlistAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isAllowlistAt" (func $isAllowlistAt))

  ;; pure flow: networkModeCode
  (func $networkModeCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isNetDenyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isAllowlistAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "networkModeCode" (func $networkModeCode))

  ;; pure flow: isFsDenyAt
  (func $isFsDenyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isFsDenyAt" (func $isFsDenyAt))

  ;; pure flow: isReadOnlyAt
  (func $isReadOnlyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isReadOnlyAt" (func $isReadOnlyAt))

  ;; pure flow: isScratchOnlyAt
  (func $isScratchOnlyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isScratchOnlyAt" (func $isScratchOnlyAt))

  ;; pure flow: filesystemModeCode
  (func $filesystemModeCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isFsDenyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isReadOnlyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isScratchOnlyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "filesystemModeCode" (func $filesystemModeCode))

  ;; pure flow: isKernelAt
  (func $isKernelAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 107)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isKernelAt" (func $isKernelAt))

  ;; pure flow: isAgentKindAt
  (func $isAgentKindAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isAgentKindAt" (func $isAgentKindAt))

  ;; pure flow: isHumanAt
  (func $isHumanAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isHumanAt" (func $isHumanAt))

  ;; pure flow: decidedByKindCode
  (func $decidedByKindCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isKernelAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isAgentKindAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isHumanAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "decidedByKindCode" (func $decidedByKindCode))

  ;; pure flow: isTimeoutKeyAt
  (func $isTimeoutKeyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isTimeoutKeyAt" (func $isTimeoutKeyAt))

  ;; pure flow: isMemoryKeyAt
  (func $isMemoryKeyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMemoryKeyAt" (func $isMemoryKeyAt))

  ;; pure flow: isMaxToolCallsKeyAt
  (func $isMaxToolCallsKeyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 120)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMaxToolCallsKeyAt" (func $isMaxToolCallsKeyAt))

  ;; pure flow: isMaxTokensKeyAt
  (func $isMaxTokensKeyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 120)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 107)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMaxTokensKeyAt" (func $isMaxTokensKeyAt))

  ;; pure flow: isRateLimitKeyAt
  (func $isRateLimitKeyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 21))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 18) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 19) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 20) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isRateLimitKeyAt" (func $isRateLimitKeyAt))

  ;; pure flow: limitKeyCode
  (func $limitKeyCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isTimeoutKeyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isMemoryKeyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isMaxToolCallsKeyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isMaxTokensKeyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isRateLimitKeyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const -1)
  )
  (export "limitKeyCode" (func $limitKeyCode))

  ;; pure flow: isKindFieldAt
  (func $isKindFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 107)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isKindFieldAt" (func $isKindFieldAt))

  ;; pure flow: isSchemaFieldAt
  (func $isSchemaFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isSchemaFieldAt" (func $isSchemaFieldAt))

  ;; pure flow: isNameFieldAt
  (func $isNameFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isNameFieldAt" (func $isNameFieldAt))

  ;; pure flow: isSpanFieldAt
  (func $isSpanFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isSpanFieldAt" (func $isSpanFieldAt))

  ;; pure flow: isInputTypeFieldAt
  (func $isInputTypeFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 84)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isInputTypeFieldAt" (func $isInputTypeFieldAt))

  ;; pure flow: isOutputTypeFieldAt
  (func $isOutputTypeFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 84)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isOutputTypeFieldAt" (func $isOutputTypeFieldAt))

  ;; pure flow: isToolsFieldAt
  (func $isToolsFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isToolsFieldAt" (func $isToolsFieldAt))

  ;; pure flow: isEffectsFieldAt
  (func $isEffectsFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isEffectsFieldAt" (func $isEffectsFieldAt))

  ;; pure flow: isPermissionsFieldAt
  (func $isPermissionsFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isPermissionsFieldAt" (func $isPermissionsFieldAt))

  ;; pure flow: isLimitsFieldAt
  (func $isLimitsFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isLimitsFieldAt" (func $isLimitsFieldAt))

  ;; pure flow: isFailureBehaviourFieldAt
  (func $isFailureBehaviourFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 66)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 118)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isFailureBehaviourFieldAt" (func $isFailureBehaviourFieldAt))

  ;; pure flow: nodeFieldCode
  (func $nodeFieldCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isKindFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isSchemaFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isNameFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isSpanFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isInputTypeFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $isOutputTypeFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $isToolsFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (call $isEffectsFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (call $isPermissionsFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (call $isLimitsFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $isFailureBehaviourFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 11))
      )
    )
    (i32.const -1)
  )
  (export "nodeFieldCode" (func $nodeFieldCode))

  ;; pure flow: isToolFieldAt
  (func $isToolFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isToolFieldAt" (func $isToolFieldAt))

  ;; pure flow: isDecisionFieldAt
  (func $isDecisionFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDecisionFieldAt" (func $isDecisionFieldAt))

  ;; pure flow: isScopeFieldAt
  (func $isScopeFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isScopeFieldAt" (func $isScopeFieldAt))

  ;; pure flow: toolFieldCode
  (func $toolFieldCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isToolFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDecisionFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isScopeFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "toolFieldCode" (func $toolFieldCode))

  ;; pure flow: isTimeoutMsFieldAt
  (func $isTimeoutMsFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 77)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isTimeoutMsFieldAt" (func $isTimeoutMsFieldAt))

  ;; pure flow: isMemoryBytesFieldAt
  (func $isMemoryBytesFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 66)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMemoryBytesFieldAt" (func $isMemoryBytesFieldAt))

  ;; pure flow: isMaxToolCallsFieldAt
  (func $isMaxToolCallsFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 120)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 84)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 67)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMaxToolCallsFieldAt" (func $isMaxToolCallsFieldAt))

  ;; pure flow: isMaxTokensFieldAt
  (func $isMaxTokensFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 120)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 84)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 107)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMaxTokensFieldAt" (func $isMaxTokensFieldAt))

  ;; pure flow: isRateLimitPerMinuteFieldAt
  (func $isRateLimitPerMinuteFieldAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 18))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 76)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 80)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 77)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isRateLimitPerMinuteFieldAt" (func $isRateLimitPerMinuteFieldAt))

  ;; pure flow: limitFieldCode
  (func $limitFieldCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isTimeoutMsFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isMemoryBytesFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isMaxToolCallsFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isMaxTokensFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isRateLimitPerMinuteFieldAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const -1)
  )
  (export "limitFieldCode" (func $limitFieldCode))

  ;; pure flow: isAgentDeclarationKindAt
  (func $isAgentDeclarationKindAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 65)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 68)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isAgentDeclarationKindAt" (func $isAgentDeclarationKindAt))

  ;; pure flow: isDeclarationSchemaAt
  (func $isDeclarationSchemaAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 32))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 46)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 46)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 18) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 19) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 20) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 21) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 22) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 23) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 24) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 25) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 26) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 27) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 28) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 29) (i32.const 46)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 30) (i32.const 118)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $byteAtIs (local.get $p0) (local.get $p1) (i32.const 31) (i32.const 49)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDeclarationSchemaAt" (func $isDeclarationSchemaAt))

  ;; pure flow: declarationKindCode
  (func $declarationKindCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $readable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $readable (call $sliceReadableK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $readable) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $readable) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isAgentDeclarationKindAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDeclarationSchemaAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "declarationKindCode" (func $declarationKindCode))

)