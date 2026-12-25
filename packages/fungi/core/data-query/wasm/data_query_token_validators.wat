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

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_slice_eq_bytes_k3 (param $a_base i32) (param $a_len i32) (param $b_base i32) (param $b_len i32) (result i32)
    (local $i i32) (local $diff i32)
    ;; Constant-time closed K3 byte-slice equality: +1 ALLOW (equal & in bounds), -1 DENY (unequal or OOB/negative)
    (if (i32.lt_s (local.get $a_base) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $a_len) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $b_base) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $b_len) (i32.const 0)) (then (return (i32.const -1))))
    (if (i64.gt_u (i64.add (i64.extend_i32_u (local.get $a_base)) (i64.extend_i32_u (local.get $a_len))) (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16))) (then (return (i32.const -1))))
    (if (i64.gt_u (i64.add (i64.extend_i32_u (local.get $b_base)) (i64.extend_i32_u (local.get $b_len))) (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16))) (then (return (i32.const -1))))
    (if (i32.ne (local.get $a_len) (local.get $b_len)) (then (return (i32.const -1))))
    (block $done (loop $lp
      (br_if $done (i32.ge_s (local.get $i) (local.get $a_len)))
      (local.set $diff (i32.or (local.get $diff) (i32.xor (i32.load8_u (i32.add (local.get $a_base) (local.get $i))) (i32.load8_u (i32.add (local.get $b_base) (local.get $i))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $lp)))
    (if (i32.ne (local.get $diff) (i32.const 0)) (then (return (i32.const -1))))
    (i32.const 1))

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

  ;; pure flow: bytesEqualK3
  (func $bytesEqualK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_slice_eq_bytes_k3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3))
  )
  (export "bytesEqualK3" (func $bytesEqualK3))

  ;; pure flow: isAsciiTrimWsByte
  (func $isAsciiTrimWsByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 9)) (then (i32.le_s (local.get $p0) (i32.const 13))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiTrimWsByte" (func $isAsciiTrimWsByte))

  ;; pure flow: wsStepAt
  (func $wsStepAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $b2 i32)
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
    (local.set $b0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (call $isAsciiTrimWsByte (local.get $b0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $b0) (i32.const 194)) (then (i32.lt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (local.get $p1))) (else (i32.const 0)))
      (then
        (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
        (if (i32.eq (local.get $b1) (i32.const 160))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $b0) (i32.const 225)) (then (i32.lt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (local.get $p1))) (else (i32.const 0)))
      (then
        (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
        (local.set $b2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 154)) (then (i32.eq (local.get $b2) (i32.const 128))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $b0) (i32.const 226)) (then (i32.lt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (local.get $p1))) (else (i32.const 0)))
      (then
        (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
        (local.set $b2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
        (if (if (result i32) (if (result i32) (i32.eq (local.get $b1) (i32.const 128)) (then (i32.ge_s (local.get $b2) (i32.const 128))) (else (i32.const 0))) (then (i32.le_s (local.get $b2) (i32.const 138))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 128)) (then (i32.eq (local.get $b2) (i32.const 168))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 128)) (then (i32.eq (local.get $b2) (i32.const 169))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 128)) (then (i32.eq (local.get $b2) (i32.const 175))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 129)) (then (i32.eq (local.get $b2) (i32.const 159))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $b0) (i32.const 227)) (then (i32.lt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (local.get $p1))) (else (i32.const 0)))
      (then
        (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
        (local.set $b2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 128)) (then (i32.eq (local.get $b2) (i32.const 128))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $b0) (i32.const 239)) (then (i32.lt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (local.get $p1))) (else (i32.const 0)))
      (then
        (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
        (local.set $b2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
        (if (if (result i32) (i32.eq (local.get $b1) (i32.const 187)) (then (i32.eq (local.get $b2) (i32.const 191))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "wsStepAt" (func $wsStepAt))

  ;; pure flow: markFoundIfZero
  (func $markFoundIfZero (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markFoundIfZero" (func $markFoundIfZero))

  ;; pure flow: nextWsIndex
  (func $nextWsIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 2)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 3)))
      )
    )
    (local.get $p2)
  )
  (export "nextWsIndex" (func $nextWsIndex))

  ;; pure flow: isNonBlankTrimmedK3
  (func $isNonBlankTrimmedK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $found i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $step i32)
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
        (local.set $step (call $wsStepAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $found (call $markFoundIfZero (local.get $found) (local.get $step)))
        (local.set $i (call $nextWsIndex (local.get $i) (local.get $step) (local.get $p1)))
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
  (export "isNonBlankTrimmedK3" (func $isNonBlankTrimmedK3))

  ;; pure flow: isParameterTypeStringAt
  (func $isParameterTypeStringAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeStringAt" (func $isParameterTypeStringAt))

  ;; pure flow: isParameterTypeIntegerAt
  (func $isParameterTypeIntegerAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeIntegerAt" (func $isParameterTypeIntegerAt))

  ;; pure flow: isParameterTypeFloatAt
  (func $isParameterTypeFloatAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeFloatAt" (func $isParameterTypeFloatAt))

  ;; pure flow: isParameterTypeBooleanAt
  (func $isParameterTypeBooleanAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeBooleanAt" (func $isParameterTypeBooleanAt))

  ;; pure flow: isParameterTypeTimestampAt
  (func $isParameterTypeTimestampAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeTimestampAt" (func $isParameterTypeTimestampAt))

  ;; pure flow: isParameterTypeUuidAt
  (func $isParameterTypeUuidAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeUuidAt" (func $isParameterTypeUuidAt))

  ;; pure flow: isParameterTypeJsonAt
  (func $isParameterTypeJsonAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 106))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeJsonAt" (func $isParameterTypeJsonAt))

  ;; pure flow: isParameterTypeBinaryAt
  (func $isParameterTypeBinaryAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isParameterTypeBinaryAt" (func $isParameterTypeBinaryAt))

  ;; pure flow: classifyParameterType
  (func $classifyParameterType (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isParameterTypeStringAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isParameterTypeIntegerAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isParameterTypeFloatAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isParameterTypeBooleanAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isParameterTypeTimestampAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $isParameterTypeUuidAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $isParameterTypeJsonAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (call $isParameterTypeBinaryAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (i32.const -1)
  )
  (export "classifyParameterType" (func $classifyParameterType))

  ;; pure flow: isKnownParameterTypeK3
  (func $isKnownParameterTypeK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $classifyParameterType (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isKnownParameterTypeK3" (func $isKnownParameterTypeK3))

  ;; pure flow: isCardinalityOptionAt
  (func $isCardinalityOptionAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCardinalityOptionAt" (func $isCardinalityOptionAt))

  ;; pure flow: isCardinalityOneAt
  (func $isCardinalityOneAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCardinalityOneAt" (func $isCardinalityOneAt))

  ;; pure flow: isCardinalityManyAt
  (func $isCardinalityManyAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCardinalityManyAt" (func $isCardinalityManyAt))

  ;; pure flow: classifyCardinality
  (func $classifyCardinality (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isCardinalityOptionAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isCardinalityOneAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isCardinalityManyAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "classifyCardinality" (func $classifyCardinality))

  ;; pure flow: isKnownCardinalityK3
  (func $isKnownCardinalityK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $classifyCardinality (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isKnownCardinalityK3" (func $isKnownCardinalityK3))

  ;; pure flow: isCommandEffectInsertAt
  (func $isCommandEffectInsertAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCommandEffectInsertAt" (func $isCommandEffectInsertAt))

  ;; pure flow: isCommandEffectUpdateAt
  (func $isCommandEffectUpdateAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCommandEffectUpdateAt" (func $isCommandEffectUpdateAt))

  ;; pure flow: isCommandEffectDeleteAt
  (func $isCommandEffectDeleteAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCommandEffectDeleteAt" (func $isCommandEffectDeleteAt))

  ;; pure flow: isCommandEffectUpsertAt
  (func $isCommandEffectUpsertAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isCommandEffectUpsertAt" (func $isCommandEffectUpsertAt))

  ;; pure flow: classifyCommandEffect
  (func $classifyCommandEffect (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isCommandEffectInsertAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isCommandEffectUpdateAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isCommandEffectDeleteAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isCommandEffectUpsertAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "classifyCommandEffect" (func $classifyCommandEffect))

  ;; pure flow: isKnownCommandEffectK3
  (func $isKnownCommandEffectK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $classifyCommandEffect (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isKnownCommandEffectK3" (func $isKnownCommandEffectK3))

  ;; pure flow: isSomeKindAt
  (func $isSomeKindAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isSomeKindAt" (func $isSomeKindAt))

  ;; pure flow: isSomeKindK3
  (func $isSomeKindK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isSomeKindAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSomeKindK3" (func $isSomeKindK3))

  ;; pure flow: isWarningSeverityAt
  (func $isWarningSeverityAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isWarningSeverityAt" (func $isWarningSeverityAt))

  ;; pure flow: isWarningSeverityK3
  (func $isWarningSeverityK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isWarningSeverityAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isWarningSeverityK3" (func $isWarningSeverityK3))

  ;; pure flow: isAsciiLetterByte
  (func $isAsciiLetterByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiLetterByte" (func $isAsciiLetterByte))

  ;; pure flow: isIdentifierStartByte
  (func $isIdentifierStartByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiLetterByte (local.get $p0)) (i32.const 1))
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
  (export "isIdentifierStartByte" (func $isIdentifierStartByte))

  ;; pure flow: isIdentifierPartByte
  (func $isIdentifierPartByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isIdentifierStartByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isIdentifierPartByte" (func $isIdentifierPartByte))

  ;; pure flow: nextScanIndex
  (func $nextScanIndex (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "nextScanIndex" (func $nextScanIndex))

  ;; pure flow: markBadPart
  (func $markBadPart (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markBadPart" (func $markBadPart))

  ;; pure flow: advanceUnlessBad
  (func $advanceUnlessBad (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1))
  )
  (export "advanceUnlessBad" (func $advanceUnlessBad))

  ;; pure flow: placeholderStartsAt
  (func $placeholderStartsAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 58))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isIdentifierStartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "placeholderStartsAt" (func $placeholderStartsAt))

  ;; pure flow: recordFoundIndex
  (func $recordFoundIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const -1)
  )
  (export "recordFoundIndex" (func $recordFoundIndex))

  ;; pure flow: advanceUnlessFound
  (func $advanceUnlessFound (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1))
  )
  (export "advanceUnlessFound" (func $advanceUnlessFound))

  ;; pure flow: markerAt
  (func $markerAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 36))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 123))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markerAt" (func $markerAt))

  ;; pure flow: markFoundHit
  (func $markFoundHit (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "markFoundHit" (func $markFoundHit))

  ;; pure flow: recordSemiIndex
  (func $recordSemiIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 59))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const -1)
  )
  (export "recordSemiIndex" (func $recordSemiIndex))

  ;; pure flow: isParameterIdentifierK3
  (func $isParameterIdentifierK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $bad i32)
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
    (if (i32.eq (call $isIdentifierStartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bad (i32.const 0))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $bad (call $markBadPart (local.get $bad) (call $isIdentifierPartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $advanceUnlessBad (local.get $bad) (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isParameterIdentifierK3" (func $isParameterIdentifierK3))

  ;; pure flow: nextPlaceholderColon
  (func $nextPlaceholderColon (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $found i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $found (i32.const -1))
    (local.set $i (local.get $p2))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $recordFoundIndex (local.get $found) (local.get $i) (call $placeholderStartsAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $advanceUnlessFound (local.get $found) (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.ge_s (local.get $found) (i32.const 0))
      (then
        (return (local.get $found))
      )
    )
    (local.get $p1)
  )
  (export "nextPlaceholderColon" (func $nextPlaceholderColon))

  ;; pure flow: placeholderEnd
  (func $placeholderEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $end i32)
    (local $j i32)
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
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $end (i32.const -1))
    (local.set $j (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $j) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $recordFoundIndex (local.get $end) (local.get $j) (call $markBadPart (i32.const 0) (call $isIdentifierPartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $j))))))
        (local.set $j (call $advanceUnlessFound (local.get $end) (local.get $j) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.ge_s (local.get $end) (i32.const 0))
      (then
        (return (local.get $end))
      )
    )
    (local.get $p1)
  )
  (export "placeholderEnd" (func $placeholderEnd))

  ;; pure flow: containsInterpolationMarkerK3
  (func $containsInterpolationMarkerK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 2))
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
        (local.set $found (call $markFoundHit (local.get $found) (call $markerAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $nextScanIndex (local.get $i) (local.get $p1)))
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
  (export "containsInterpolationMarkerK3" (func $containsInterpolationMarkerK3))

  ;; pure flow: hasStackedStatementK3
  (func $hasStackedStatementK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $semi i32)
    (local $__while_fuel_0 i32)
    (local $nonBlank i32)
    (local $j i32)
    (local $__while_fuel_1 i32)
    (local $step i32)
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
    (local.set $i (i32.const 0))
    (local.set $semi (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $semi (call $recordSemiIndex (local.get $semi) (local.get $i) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $nextScanIndex (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (if (i32.lt_s (local.get $semi) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nonBlank (i32.const 0))
    (local.set $j (call $nextScanIndex (local.get $semi) (local.get $p1)))
    (block $while_exit_1
      (loop $while_loop_1
        (br_if $while_exit_1 (i32.ge_s (local.get $j) (local.get $p1)))
        (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
        (local.set $step (call $wsStepAt (local.get $p0) (local.get $p1) (local.get $j)))
        (local.set $nonBlank (call $markFoundIfZero (local.get $nonBlank) (local.get $step)))
        (local.set $j (call $nextWsIndex (local.get $j) (local.get $step) (local.get $p1)))
        (br $while_loop_1)
      )
    )
    (if (i32.eq (local.get $nonBlank) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "hasStackedStatementK3" (func $hasStackedStatementK3))

)