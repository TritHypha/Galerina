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
  (func $fungi_checked_add_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $r)) (i64.xor (local.get $b) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.mul (local.get $a) (local.get $b)))
    ;; no type is wider than i64 → detect overflow by dividing the product back; nested if guards a!=0.
    (if (i64.ne (local.get $a) (i64.const 0))
      (then (if (i64.ne (i64.div_s (local.get $r) (local.get $a)) (local.get $b)) (then unreachable))))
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

  ;; pure flow: isHexByte
  (func $isHexByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 70))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 102))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isHexByte" (func $isHexByte))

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

  ;; pure flow: isKnownDecodeModeK3
  (func $isKnownDecodeModeK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 116))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 109))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 99))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 117))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 109))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 106))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 115))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 95))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 108))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 110))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 115))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isKnownDecodeModeK3" (func $isKnownDecodeModeK3))

  ;; pure flow: isKnownSchemaKindK3
  (func $isKnownSchemaKindK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $b0 i32)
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
    (local.set $b0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (if (i32.ne (local.get $b0) (i32.const 110))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (if (i32.ne (local.get $b0) (i32.const 97))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 121))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (if (i32.eq (local.get $b0) (i32.const 111))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 98))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 106))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $b0) (i32.const 115))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 116))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 110))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 103))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $b0) (i32.const 110))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 98))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (i32.eq (local.get $b0) (i32.const 105))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 103))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $b0) (i32.const 98))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "isKnownSchemaKindK3" (func $isKnownSchemaKindK3))

  ;; pure flow: isValidJsonPointerK3
  (func $isValidJsonPointerK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isValidJsonPointerK3" (func $isValidJsonPointerK3))

  ;; pure flow: classifyJsonValueKindCode
  (func $classifyJsonValueKindCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $b0 i32)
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
    (local.set $b0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (if (i32.ne (local.get $b0) (i32.const 105))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (if (i32.eq (local.get $b0) (i32.const 110))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $b0) (i32.const 98))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (if (i32.ne (local.get $b0) (i32.const 97))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 121))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (if (i32.eq (local.get $b0) (i32.const 115))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 116))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 110))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 103))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $b0) (i32.const 111))
          (then
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 98))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 106))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 6))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "classifyJsonValueKindCode" (func $classifyJsonValueKindCode))

  ;; pure flow: isKnownJsonValueKindK3
  (func $isKnownJsonValueKindK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $classifyJsonValueKindCode (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $code) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isKnownJsonValueKindK3" (func $isKnownJsonValueKindK3))

  ;; pure flow: isTaintedLabelK3
  (func $isTaintedLabelK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isTaintedLabelK3" (func $isTaintedLabelK3))

  ;; pure flow: isFourHexDigitsK3
  (func $isFourHexDigitsK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const -1))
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
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (i32.const 4)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isHexByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isFourHexDigitsK3" (func $isFourHexDigitsK3))

  ;; pure flow: isUtf8BomPrefixK3
  (func $isUtf8BomPrefixK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 239))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 187))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 191))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isUtf8BomPrefixK3" (func $isUtf8BomPrefixK3))

  ;; pure flow: isJsonWhitespaceByteK3
  (func $isJsonWhitespaceByteK3 (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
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
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isJsonWhitespaceByteK3" (func $isJsonWhitespaceByteK3))

  ;; pure flow: classifyJsonLeadByte
  (func $classifyJsonLeadByte (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 110))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 116))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 102))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 5))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 91))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 123))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const -1)
  )
  (export "classifyJsonLeadByte" (func $classifyJsonLeadByte))

  ;; pure flow: classifyJsonEscapeByte
  (func $classifyJsonEscapeByte (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 98))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 102))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 110))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 114))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 116))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 117))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const -1)
  )
  (export "classifyJsonEscapeByte" (func $classifyJsonEscapeByte))

  ;; pure flow: isUnescapedStringByteK3
  (func $isUnescapedStringByteK3 (param $p0 i32) (result i32)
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
    (if (i32.lt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isUnescapedStringByteK3" (func $isUnescapedStringByteK3))

  ;; pure flow: validateJsonLiteralK3
  (func $validateJsonLiteralK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 3))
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
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.ne (local.get $p1) (i32.const 4))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 110))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (if (i32.ne (local.get $p1) (i32.const 4))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateJsonLiteralK3" (func $validateJsonLiteralK3))

  ;; pure flow: leadingMinusOffset
  (func $leadingMinusOffset (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "leadingMinusOffset" (func $leadingMinusOffset))

  ;; pure flow: nextSafeIntAcc
  (func $nextSafeIntAcc (param $p0 i64) (param $p1 i32) (result i64)
    (local $d i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 48))
      (then
        (return (i64.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 57))
      (then
        (return (i64.const -1))
      )
    )
    (local.set $d (call $fungi_checked_sub_i64 (i64.extend_i32_s (local.get $p1)) (i64.const 48)))
    (call $fungi_checked_add_i64 (call $fungi_checked_mul_i64 (local.get $p0) (i64.const 10)) (local.get $d))
  )
  (export "nextSafeIntAcc" (func $nextSafeIntAcc))

  ;; pure flow: validateJsonIntegerTokenK3
  (func $validateJsonIntegerTokenK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $digitsLen i32)
    (local $first i32)
    (local $m1 i64)
    (local $m2 i64)
    (local $maxSafe i64)
    (local $acc i64)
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
    (local.set $pos (call $leadingMinusOffset (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))))
    (if (i32.lt_s (local.get $pos) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $pos) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $pos) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $digitsLen (call $fungi_checked_sub_i32 (local.get $p1) (local.get $pos)))
    (if (i32.gt_s (local.get $digitsLen) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $first (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $pos)))
    (if (i32.ne (call $isDigitByte (local.get $first)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $first) (i32.const 48))
      (then
        (if (i32.eq (local.get $pos) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $digitsLen) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (local.set $m1 (i64.const 900719925))
    (local.set $m2 (i64.const 10000000))
    (local.set $maxSafe (call $fungi_checked_add_i64 (call $fungi_checked_mul_i64 (local.get $m1) (local.get $m2)) (i64.const 4740991)))
    (local.set $acc (i64.const 0))
    (local.set $i (local.get $pos))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $acc (call $nextSafeIntAcc (local.get $acc) (local.get $b)))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i64.lt_s (local.get $acc) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $acc) (local.get $maxSafe))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateJsonIntegerTokenK3" (func $validateJsonIntegerTokenK3))

  ;; pure flow: encodedCharByteCost
  (func $encodedCharByteCost (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65535))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 128))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 2048))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 3)
  )
  (export "encodedCharByteCost" (func $encodedCharByteCost))

  ;; pure flow: utf8ByteLengthOfCodeUnit
  (func $utf8ByteLengthOfCodeUnit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65535))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 127))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 2047))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 3)
  )
  (export "utf8ByteLengthOfCodeUnit" (func $utf8ByteLengthOfCodeUnit))

)