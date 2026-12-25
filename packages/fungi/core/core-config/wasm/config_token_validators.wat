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

  ;; pure flow: combineAllOk
  (func $combineAllOk (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "combineAllOk" (func $combineAllOk))

  ;; pure flow: isDigitByte
  (func $isDigitByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDigitByte" (func $isDigitByte))

  ;; pure flow: isNonZeroDigitByte
  (func $isNonZeroDigitByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 49))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isNonZeroDigitByte" (func $isNonZeroDigitByte))

  ;; pure flow: isUpperByte
  (func $isUpperByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 90))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isUpperByte" (func $isUpperByte))

  ;; pure flow: isLowerByte
  (func $isLowerByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 122))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isLowerByte" (func $isLowerByte))

  ;; pure flow: isAlphaNumByte
  (func $isAlphaNumByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isUpperByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (call $isLowerByte (local.get $p0))
  )
  (export "isAlphaNumByte" (func $isAlphaNumByte))

  ;; pure flow: isEnvVarStartByte
  (func $isEnvVarStartByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (call $isUpperByte (local.get $p0))
  )
  (export "isEnvVarStartByte" (func $isEnvVarStartByte))

  ;; pure flow: isEnvVarTailByte
  (func $isEnvVarTailByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (call $isUpperByte (local.get $p0))
  )
  (export "isEnvVarTailByte" (func $isEnvVarTailByte))

  ;; pure flow: isEnvVarNameK3
  (func $isEnvVarNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isEnvVarStartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isEnvVarTailByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isEnvVarNameK3" (func $isEnvVarNameK3))

  ;; pure flow: isCanonicalIndexKeyK3
  (func $isCanonicalIndexKeyK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $first i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 10))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $first (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $isDigitByte (local.get $first)))
      )
    )
    (if (i32.ne (call $isNonZeroDigitByte (local.get $first)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isDigitByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isCanonicalIndexKeyK3" (func $isCanonicalIndexKeyK3))

  ;; pure flow: isNonControlByte
  (func $isNonControlByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 127))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isNonControlByte" (func $isNonControlByte))

  ;; pure flow: isControlFreeStringK3
  (func $isControlFreeStringK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 8192))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isNonControlByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isControlFreeStringK3" (func $isControlFreeStringK3))

  ;; pure flow: isDetailAllowedByte
  (func $isDetailAllowedByte (param $p0 i32) (result i32)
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
    (call $isNonControlByte (local.get $p0))
  )
  (export "isDetailAllowedByte" (func $isDetailAllowedByte))

  ;; pure flow: isDetailStringK3
  (func $isDetailStringK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 8192))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isDetailAllowedByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isDetailStringK3" (func $isDetailStringK3))

  ;; pure flow: isSuggestionIdStartByte
  (func $isSuggestionIdStartByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (call $isLowerByte (local.get $p0))
  )
  (export "isSuggestionIdStartByte" (func $isSuggestionIdStartByte))

  ;; pure flow: isSuggestionIdTailByte
  (func $isSuggestionIdTailByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (call $isSuggestionIdStartByte (local.get $p0))
  )
  (export "isSuggestionIdTailByte" (func $isSuggestionIdTailByte))

  ;; pure flow: isSuggestionIdK3
  (func $isSuggestionIdK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isSuggestionIdStartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isSuggestionIdTailByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isSuggestionIdK3" (func $isSuggestionIdK3))

  ;; pure flow: relPathStep
  (func $relPathStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isNonControlByte (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 92))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 47))
      (then
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 46))
      (then
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 3))
      )
    )
    (i32.const 3)
  )
  (export "relPathStep" (func $relPathStep))

  ;; pure flow: isRelativePathK3
  (func $isRelativePathK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $state (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $state (call $relPathStep (local.get $state) (local.get $b)))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $state) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $state) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRelativePathK3" (func $isRelativePathK3))

  ;; pure flow: isSemverExtraByte
  (func $isSemverExtraByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (call $isAlphaNumByte (local.get $p0))
  )
  (export "isSemverExtraByte" (func $isSemverExtraByte))

  ;; pure flow: semverStep
  (func $semverStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 46))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 46))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 45))
          (then
            (return (i32.const 6))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 43))
          (then
            (return (i32.const 8))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.eq (call $isSemverExtraByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (if (i32.eq (call $isSemverExtraByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 7))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 43))
          (then
            (return (i32.const 8))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (if (i32.eq (call $isSemverExtraByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (if (i32.eq (call $isSemverExtraByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "semverStep" (func $semverStep))

  ;; pure flow: isPinnedSemverK3
  (func $isPinnedSemverK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $state (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $state (call $semverStep (local.get $state) (local.get $b)))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $state) (i32.const 5))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $state) (i32.const 7))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $state) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPinnedSemverK3" (func $isPinnedSemverK3))

  ;; pure flow: toLowerAsciiByte
  (func $toLowerAsciiByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 90))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 32)))
      )
    )
    (local.get $p0)
  )
  (export "toLowerAsciiByte" (func $toLowerAsciiByte))

  ;; pure flow: eqLowerByte
  (func $eqLowerByte (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $toLowerAsciiByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2))) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "eqLowerByte" (func $eqLowerByte))

  ;; pure flow: matchesGalerinaPrefixAt
  (func $matchesGalerinaPrefixAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 103)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (i32.const 97)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (i32.const 108)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (i32.const 114)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (i32.const 105)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (i32.const 110)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 97)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "matchesGalerinaPrefixAt" (func $matchesGalerinaPrefixAt))

  ;; pure flow: isLoPackageGraphAliasK3
  (func $isLoPackageGraphAliasK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 13))
      (then
        (if (i32.ne (call $matchesGalerinaPrefixAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 46)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 111)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 99)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 107)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (if (i32.eq (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 112)) (i32.const 1))
          (then
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 97)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 2) (i32.const 99)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 107)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 97)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 103)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 101)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 45)) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (return (call $matchesGalerinaPrefixAt (local.get $p0) (local.get $p1) (i32.const 8)))
          )
        )
        (if (i32.ne (call $matchesGalerinaPrefixAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 45)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 112)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 114)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 111)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 102)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 105)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 101)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 22))
      (then
        (if (i32.ne (call $matchesGalerinaPrefixAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 45)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 112)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 97)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 99)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 107)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 13) (i32.const 97)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 103)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 16) (i32.const 45)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 103)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 18) (i32.const 114)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 19) (i32.const 97)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 20) (i32.const 112)) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $eqLowerByte (local.get $p0) (local.get $p1) (i32.const 21) (i32.const 104)))
      )
    )
    (i32.const -1)
  )
  (export "isLoPackageGraphAliasK3" (func $isLoPackageGraphAliasK3))

  ;; pure flow: buildFlagScanStep
  (func $buildFlagScanStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 100))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 45))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 45))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (if (i32.eq (call $isLowerByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 61))
      (then
        (return (call $fungi_checked_add_i32 (i32.const 100) (local.get $p0)))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 33))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isSuggestionIdTailByte (local.get $p1)) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (i32.const -1)
  )
  (export "buildFlagScanStep" (func $buildFlagScanStep))

  ;; pure flow: scanBuildFlagPrefix
  (func $scanBuildFlagPrefix (param $p0 i32) (param $p1 i32) (result i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $state (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $state (call $buildFlagScanStep (local.get $state) (local.get $b) (local.get $i)))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.lt_s (local.get $state) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $state)
  )
  (export "scanBuildFlagPrefix" (func $scanBuildFlagPrefix))

)