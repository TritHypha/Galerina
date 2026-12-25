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
    (i32.const -1)
  )
  (export "isAsciiLetterByte" (func $isAsciiLetterByte))

  ;; pure flow: isAsciiDigitByte
  (func $isAsciiDigitByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAsciiDigitByte" (func $isAsciiDigitByte))

  ;; pure flow: isAsciiAlnumByte
  (func $isAsciiAlnumByte (param $p0 i32) (result i32)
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
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAsciiAlnumByte" (func $isAsciiAlnumByte))

  ;; pure flow: isHexLowerByte
  (func $isHexLowerByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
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
  (export "isHexLowerByte" (func $isHexLowerByte))

  ;; pure flow: isAuditIdBodyByte
  (func $isAuditIdBodyByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAuditIdBodyByte" (func $isAuditIdBodyByte))

  ;; pure flow: isAuditIdK3
  (func $isAuditIdK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $first i32)
    (local $acc i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $ch i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 128))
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
    (if (i32.ne (call $isAsciiAlnumByte (local.get $first)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ch (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isAuditIdBodyByte (local.get $ch))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isAuditIdK3" (func $isAuditIdK3))

  ;; pure flow: isIsoUtcFormatK3
  (func $isIsoUtcFormatK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
    (local $i i32)
    (local $end i32)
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
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (local.get $p1) (i32.const 20)) (then (i32.ne (local.get $p1) (i32.const 22))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 23))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 24))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 84))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 17))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 18))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 20))
      (then
        (if (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 19)) (i32.const 90))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 19)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))) (i32.const 90))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 20))
    (local.set $end (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $end)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isAsciiDigitByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isIsoUtcFormatK3" (func $isIsoUtcFormatK3))

  ;; pure flow: isHex64LowerK3
  (func $isHex64LowerK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (i32.const 64)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isHexLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isHex64LowerK3" (func $isHex64LowerK3))

  ;; pure flow: isProofIdK3
  (func $isProofIdK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (local.get $p1) (i32.const 30))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 102))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 6))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (i32.const 30)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isHexLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isProofIdK3" (func $isProofIdK3))

  ;; pure flow: isDigestNameByte
  (func $isDigestNameByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 64))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDigestNameByte" (func $isDigestNameByte))

  ;; pure flow: isDigestNameK3
  (func $isDigestNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isDigestNameByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isDigestNameK3" (func $isDigestNameK3))

  ;; pure flow: isDigestVersionByte
  (func $isDigestVersionByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 43))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDigestVersionByte" (func $isDigestVersionByte))

  ;; pure flow: isDigestVersionK3
  (func $isDigestVersionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isDigestVersionByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isDigestVersionK3" (func $isDigestVersionK3))

  ;; pure flow: isPrintableAsciiNoSpaceByte
  (func $isPrintableAsciiNoSpaceByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 33)) (then (i32.le_s (local.get $p0) (i32.const 126))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPrintableAsciiNoSpaceByte" (func $isPrintableAsciiNoSpaceByte))

  ;; pure flow: isRoutePathAsciiK3
  (func $isRoutePathAsciiK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 47))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isPrintableAsciiNoSpaceByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isRoutePathAsciiK3" (func $isRoutePathAsciiK3))

  ;; pure flow: isJsIdentStartByte
  (func $isJsIdentStartByte (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 36))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isJsIdentStartByte" (func $isJsIdentStartByte))

  ;; pure flow: isJsIdentBodyByte
  (func $isJsIdentBodyByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 36))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isJsIdentBodyByte" (func $isJsIdentBodyByte))

  ;; pure flow: isJsIdentifierK3
  (func $isJsIdentifierK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (call $isJsIdentStartByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isJsIdentBodyByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isJsIdentifierK3" (func $isJsIdentifierK3))

  ;; pure flow: isDiagCodeBodyByte
  (func $isDiagCodeBodyByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDiagCodeBodyByte" (func $isDiagCodeBodyByte))

  ;; pure flow: isDiagnosticCodeK3
  (func $isDiagnosticCodeK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (call $isAsciiLetterByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isDiagCodeBodyByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isDiagnosticCodeK3" (func $isDiagnosticCodeK3))

  ;; pure flow: isPolicyIdBodyByte
  (func $isPolicyIdBodyByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPolicyIdBodyByte" (func $isPolicyIdBodyByte))

  ;; pure flow: isPolicyIdK3
  (func $isPolicyIdK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (call $isAsciiLetterByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isPolicyIdBodyByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isPolicyIdK3" (func $isPolicyIdK3))

  ;; pure flow: isFungiCodeBodyByte
  (func $isFungiCodeBodyByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isFungiCodeBodyByte" (func $isFungiCodeBodyByte))

  ;; pure flow: isFungiCodeK3
  (func $isFungiCodeK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 54))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 70))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 85))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 78))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 71))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 73))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 6))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isFungiCodeBodyByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isFungiCodeK3" (func $isFungiCodeK3))

  ;; pure flow: isFieldNameBodyByte
  (func $isFieldNameBodyByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isFieldNameBodyByte" (func $isFieldNameBodyByte))

  ;; pure flow: isFieldNameK3
  (func $isFieldNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (if (i32.ne (call $isAsciiLetterByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isFieldNameBodyByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isFieldNameK3" (func $isFieldNameK3))

  ;; pure flow: isNonZeroByte
  (func $isNonZeroByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isNonZeroByte" (func $isNonZeroByte))

  ;; pure flow: isAuditPathValidK3
  (func $isAuditPathValidK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $acc i32)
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
    (local.set $acc (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $combineAllOk (local.get $acc) (call $isNonZeroByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "isAuditPathValidK3" (func $isAuditPathValidK3))

  ;; pure flow: isUriSchemeCharByte
  (func $isUriSchemeCharByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnumByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 43))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isUriSchemeCharByte" (func $isUriSchemeCharByte))

  ;; pure flow: nextSchemeState
  (func $nextSchemeState (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isUriSchemeCharByte (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "nextSchemeState" (func $nextSchemeState))

  ;; pure flow: hasUriSchemePrefix
  (func $hasUriSchemePrefix (param $p0 i32) (param $p1 i32) (result i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isAsciiLetterByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $state (i32.const 0))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $state (call $nextSchemeState (local.get $state) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $state) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "hasUriSchemePrefix" (func $hasUriSchemePrefix))

  ;; pure flow: isSlashByte
  (func $isSlashByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSlashByte" (func $isSlashByte))

  ;; pure flow: nextDotDotState
  (func $nextDotDotState (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isSlashByte (local.get $p1)) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.eq (local.get $p1) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 3)
  )
  (export "nextDotDotState" (func $nextDotDotState))

  ;; pure flow: hasDotDotSegment
  (func $hasDotDotSegment (param $p0 i32) (param $p1 i32) (result i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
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
        (local.set $state (call $nextDotDotState (local.get $state) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $state) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $state) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "hasDotDotSegment" (func $hasDotDotSegment))

  ;; pure flow: aiSafePathClass
  (func $aiSafePathClass (param $p0 i32) (param $p1 i32) (result i32)
    (local $b0 i32)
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
    (local.set $b0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.eq (call $isSlashByte (local.get $b0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $b0) (i32.const 126))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ge_s (local.get $p1) (i32.const 3)) (then (i32.eq (call $isAsciiLetterByte (local.get $b0)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 58))) (else (i32.const 0))) (then (i32.eq (call $isSlashByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2))) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $hasUriSchemePrefix (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $hasDotDotSegment (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 3)
  )
  (export "aiSafePathClass" (func $aiSafePathClass))

)