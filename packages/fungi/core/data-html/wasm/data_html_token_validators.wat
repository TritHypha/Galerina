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

  ;; pure flow: leadingCandidate
  (func $leadingCandidate (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p2)
  )
  (export "leadingCandidate" (func $leadingCandidate))

  ;; pure flow: keepStartIfSeen
  (func $keepStartIfSeen (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p2)
  )
  (export "keepStartIfSeen" (func $keepStartIfSeen))

  ;; pure flow: keepEndIfWs
  (func $keepEndIfWs (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (local.get $p1)
  )
  (export "keepEndIfWs" (func $keepEndIfWs))

  ;; pure flow: advanceTrimIndex
  (func $advanceTrimIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (call $incBounded (local.get $p0) (local.get $p2)))
      )
    )
    (call $nextWsIndex (local.get $p0) (local.get $p1) (local.get $p2))
  )
  (export "advanceTrimIndex" (func $advanceTrimIndex))

  ;; pure flow: trimStartByte
  (func $trimStartByte (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $seen i32)
    (local $start i32)
    (local $__while_fuel_0 i32)
    (local $step i32)
    (local $next i32)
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
    (local.set $i (i32.const 0))
    (local.set $seen (i32.const 0))
    (local.set $start (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $step (call $wsStepAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $next (call $advanceTrimIndex (local.get $i) (local.get $step) (local.get $p1)))
        (local.set $start (call $keepStartIfSeen (local.get $seen) (local.get $start) (call $leadingCandidate (local.get $step) (local.get $i) (local.get $next))))
        (local.set $seen (call $markFoundIfZero (local.get $seen) (local.get $step)))
        (local.set $i (local.get $next))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $seen) (i32.const 1))
      (then
        (return (local.get $start))
      )
    )
    (local.get $p1)
  )
  (export "trimStartByte" (func $trimStartByte))

  ;; pure flow: trimEndByte
  (func $trimEndByte (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $end i32)
    (local $__while_fuel_0 i32)
    (local $step i32)
    (local $next i32)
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
    (local.set $i (i32.const 0))
    (local.set $end (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $step (call $wsStepAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $next (call $advanceTrimIndex (local.get $i) (local.get $step) (local.get $p1)))
        (local.set $end (call $keepEndIfWs (local.get $step) (local.get $end) (local.get $next)))
        (local.set $i (local.get $next))
        (br $while_loop_0)
      )
    )
    (local.get $end)
  )
  (export "trimEndByte" (func $trimEndByte))

  ;; pure flow: asciiLowerByte
  (func $asciiLowerByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 90))
      (then
        (return (local.get $p0))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 32))
  )
  (export "asciiLowerByte" (func $asciiLowerByte))

  ;; pure flow: eqAsciiLowerByte
  (func $eqAsciiLowerByte (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $asciiLowerByte (local.get $p0)) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqAsciiLowerByte" (func $eqAsciiLowerByte))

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

  ;; pure flow: isDocumentModeAt
  (func $isDocumentModeAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDocumentModeAt" (func $isDocumentModeAt))

  ;; pure flow: isFragmentModeAt
  (func $isFragmentModeAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isFragmentModeAt" (func $isFragmentModeAt))

  ;; pure flow: classifyHtmlParseMode
  (func $classifyHtmlParseMode (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isDocumentModeAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isFragmentModeAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "classifyHtmlParseMode" (func $classifyHtmlParseMode))

  ;; pure flow: isLinksTargetAt
  (func $isLinksTargetAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 108))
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
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isLinksTargetAt" (func $isLinksTargetAt))

  ;; pure flow: isTextTargetAt
  (func $isTextTargetAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isTextTargetAt" (func $isTextTargetAt))

  ;; pure flow: isMetadataTargetAt
  (func $isMetadataTargetAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isMetadataTargetAt" (func $isMetadataTargetAt))

  ;; pure flow: isTitleTargetAt
  (func $isTitleTargetAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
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
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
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
    (i32.const 1)
  )
  (export "isTitleTargetAt" (func $isTitleTargetAt))

  ;; pure flow: classifyHtmlExtractionTarget
  (func $classifyHtmlExtractionTarget (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isLinksTargetAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isTextTargetAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isMetadataTargetAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isTitleTargetAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "classifyHtmlExtractionTarget" (func $classifyHtmlExtractionTarget))

  ;; pure flow: isElementKindAt
  (func $isElementKindAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isElementKindAt" (func $isElementKindAt))

  ;; pure flow: isAttributeKindAt
  (func $isAttributeKindAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isAttributeKindAt" (func $isAttributeKindAt))

  ;; pure flow: isUrlKindAt
  (func $isUrlKindAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isUrlKindAt" (func $isUrlKindAt))

  ;; pure flow: classifyHtmlUnsafeKind
  (func $classifyHtmlUnsafeKind (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isElementKindAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isAttributeKindAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isUrlKindAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "classifyHtmlUnsafeKind" (func $classifyHtmlUnsafeKind))

  ;; pure flow: isRemovedActionAt
  (func $isRemovedActionAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isRemovedActionAt" (func $isRemovedActionAt))

  ;; pure flow: isEscapedActionAt
  (func $isEscapedActionAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isEscapedActionAt" (func $isEscapedActionAt))

  ;; pure flow: classifyHtmlUnsafeAction
  (func $classifyHtmlUnsafeAction (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isRemovedActionAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isEscapedActionAt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "classifyHtmlUnsafeAction" (func $classifyHtmlUnsafeAction))

  ;; pure flow: knownFromCodeK3
  (func $knownFromCodeK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "knownFromCodeK3" (func $knownFromCodeK3))

  ;; pure flow: isKnownHtmlParseModeK3
  (func $isKnownHtmlParseModeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $knownFromCodeK3 (call $classifyHtmlParseMode (local.get $p0) (local.get $p1)))
  )
  (export "isKnownHtmlParseModeK3" (func $isKnownHtmlParseModeK3))

  ;; pure flow: isKnownHtmlExtractionTargetK3
  (func $isKnownHtmlExtractionTargetK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $knownFromCodeK3 (call $classifyHtmlExtractionTarget (local.get $p0) (local.get $p1)))
  )
  (export "isKnownHtmlExtractionTargetK3" (func $isKnownHtmlExtractionTargetK3))

  ;; pure flow: isKnownHtmlUnsafeKindK3
  (func $isKnownHtmlUnsafeKindK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $knownFromCodeK3 (call $classifyHtmlUnsafeKind (local.get $p0) (local.get $p1)))
  )
  (export "isKnownHtmlUnsafeKindK3" (func $isKnownHtmlUnsafeKindK3))

  ;; pure flow: isKnownHtmlUnsafeActionK3
  (func $isKnownHtmlUnsafeActionK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $knownFromCodeK3 (call $classifyHtmlUnsafeAction (local.get $p0) (local.get $p1)))
  )
  (export "isKnownHtmlUnsafeActionK3" (func $isKnownHtmlUnsafeActionK3))

  ;; pure flow: isScriptTagAt
  (func $isScriptTagAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 115))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 99))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 112))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 116))))
    (local.get $ok)
  )
  (export "isScriptTagAt" (func $isScriptTagAt))

  ;; pure flow: isIframeTagAt
  (func $isIframeTagAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 105))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 102))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 97))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 109))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))))
    (local.get $ok)
  )
  (export "isIframeTagAt" (func $isIframeTagAt))

  ;; pure flow: isObjectTagAt
  (func $isObjectTagAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 111))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 98))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 106))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 99))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 116))))
    (local.get $ok)
  )
  (export "isObjectTagAt" (func $isObjectTagAt))

  ;; pure flow: isEmbedTagAt
  (func $isEmbedTagAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 101))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 109))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 98))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 100))))
    (local.get $ok)
  )
  (export "isEmbedTagAt" (func $isEmbedTagAt))

  ;; pure flow: isBaseTagAt
  (func $isBaseTagAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 98))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 115))))
    (local.set $ok (call $combineAllOk (local.get $ok) (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))))
    (local.get $ok)
  )
  (export "isBaseTagAt" (func $isBaseTagAt))

  ;; pure flow: isForbiddenTagSpan
  (func $isForbiddenTagSpan (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isScriptTagAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isIframeTagAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isObjectTagAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isEmbedTagAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isBaseTagAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isForbiddenTagSpan" (func $isForbiddenTagSpan))

  ;; pure flow: classifyAllowlistedTag
  (func $classifyAllowlistedTag (param $p0 i32) (param $p1 i32) (result i32)
    (local $s i32)
    (local $e i32)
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
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $s (call $trimStartByte (local.get $p0) (local.get $p1)))
    (local.set $e (call $trimEndByte (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $s) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $s) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $e) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $s) (local.get $e))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isForbiddenTagSpan (local.get $p0) (local.get $p1) (local.get $s) (call $fungi_checked_sub_i32 (local.get $e) (local.get $s))) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 1)
  )
  (export "classifyAllowlistedTag" (func $classifyAllowlistedTag))

  ;; pure flow: classifyAllowlistedAttribute
  (func $classifyAllowlistedAttribute (param $p0 i32) (param $p1 i32) (result i32)
    (local $s i32)
    (local $e i32)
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
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $s (call $trimStartByte (local.get $p0) (local.get $p1)))
    (local.set $e (call $trimEndByte (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $s) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $s) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $e) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $s) (local.get $e))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.lt_s (call $fungi_checked_sub_i32 (local.get $e) (local.get $s)) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $s) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $s)) (i32.const 111)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $eqAsciiLowerByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $s) (i32.const 1))) (i32.const 110)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 3)
  )
  (export "classifyAllowlistedAttribute" (func $classifyAllowlistedAttribute))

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
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 119))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 103))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isWarningSeverityK3" (func $isWarningSeverityK3))

)