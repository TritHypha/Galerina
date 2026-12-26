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

  ;; pure flow: unitAt
  (func $unitAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $off i32)
    (local $byteLen i32)
    (local $lo i32)
    (local $hi i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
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
    (local.set $off (call $fungi_checked_mul_i32 (local.get $p2) (i32.const 2)))
    (local.set $byteLen (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 2)))
    (local.set $lo (call $fungi_slice_read_u8 (local.get $p0) (local.get $byteLen) (local.get $off)))
    (local.set $hi (call $fungi_slice_read_u8 (local.get $p0) (local.get $byteLen) (call $fungi_checked_add_i32 (local.get $off) (i32.const 1))))
    (call $fungi_checked_add_i32 (local.get $lo) (call $fungi_checked_mul_i32 (local.get $hi) (i32.const 256)))
  )
  (export "unitAt" (func $unitAt))

  ;; pure flow: addSmall
  (func $addSmall (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const 1024))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const 1024))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "addSmall" (func $addSmall))

  ;; pure flow: orBit
  (func $orBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 1))))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "orBit" (func $orBit))

  ;; pure flow: bitIf
  (func $bitIf (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const 0)
  )
  (export "bitIf" (func $bitIf))

  ;; pure flow: isAsciiLetterOrUnderscore
  (func $isAsciiLetterOrUnderscore (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiLetterOrUnderscore" (func $isAsciiLetterOrUnderscore))

  ;; pure flow: isAsciiDigit
  (func $isAsciiDigit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiDigit" (func $isAsciiDigit))

  ;; pure flow: isAsciiLowerOrDigit
  (func $isAsciiLowerOrDigit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (i32.const 0)
  )
  (export "isAsciiLowerOrDigit" (func $isAsciiLowerOrDigit))

  ;; pure flow: isAsciiLowerDigitOrUnderscore
  (func $isAsciiLowerDigitOrUnderscore (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiLowerDigitOrUnderscore" (func $isAsciiLowerDigitOrUnderscore))

  ;; pure flow: isAsciiWs
  (func $isAsciiWs (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (i32.const 0)
  )
  (export "isAsciiWs" (func $isAsciiWs))

  ;; pure flow: isWordBoundaryAt
  (func $isWordBoundaryAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $cu i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $cu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (if (result i32) (i32.ge_s (local.get $cu) (i32.const 65)) (then (i32.le_s (local.get $cu) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $cu) (i32.const 97)) (then (i32.le_s (local.get $cu) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $cu) (i32.const 48)) (then (i32.le_s (local.get $cu) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $cu) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isWordBoundaryAt" (func $isWordBoundaryAt))

  ;; pure flow: eq3
  (func $eq3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 250))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq3" (func $eq3))

  ;; pure flow: eq4
  (func $eq4 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 250))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq4" (func $eq4))

  ;; pure flow: eq5
  (func $eq5 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 248))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq5" (func $eq5))

  ;; pure flow: eq6
  (func $eq6 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 248))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq5 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6) (local.get $p7)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (local.get $p8))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq6" (func $eq6))

  ;; pure flow: eq7
  (func $eq7 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 246))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6) (local.get $p7) (local.get $p8)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (local.get $p9))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq7" (func $eq7))

  ;; pure flow: isInt64Name
  (func $isInt64Name (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 54) (i32.const 52))
  )
  (export "isInt64Name" (func $isInt64Name))

  ;; pure flow: isUInt64Name
  (func $isUInt64Name (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 85) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 54) (i32.const 52))
  )
  (export "isUInt64Name" (func $isUInt64Name))

  ;; pure flow: isFloatName
  (func $isFloatName (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116))
  )
  (export "isFloatName" (func $isFloatName))

  ;; pure flow: isDoubleName
  (func $isDoubleName (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 68) (i32.const 111) (i32.const 117) (i32.const 98) (i32.const 108) (i32.const 101))
  )
  (export "isDoubleName" (func $isDoubleName))

  ;; pure flow: isFloat64Name
  (func $isFloat64Name (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116) (i32.const 54) (i32.const 52))
  )
  (export "isFloat64Name" (func $isFloat64Name))

  ;; pure flow: isFloat32Name
  (func $isFloat32Name (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116) (i32.const 51) (i32.const 50))
  )
  (export "isFloat32Name" (func $isFloat32Name))

  ;; pure flow: isFloat16Name
  (func $isFloat16Name (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116) (i32.const 49) (i32.const 54))
  )
  (export "isFloat16Name" (func $isFloat16Name))

  ;; pure flow: isMoneyWatTypeName
  (func $isMoneyWatTypeName (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 77) (i32.const 111) (i32.const 110) (i32.const 101) (i32.const 121)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 60))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isMoneyWatTypeName" (func $isMoneyWatTypeName))

  ;; pure flow: galerinaTypeToWatCode
  (func $galerinaTypeToWatCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $first i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isInt64Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isUInt64Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isFloatName (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isDoubleName (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isFloat64Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isFloat32Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isFloat16Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (local.set $first (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.ne (call $isAsciiLetterOrUnderscore (local.get $first)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "galerinaTypeToWatCode" (func $galerinaTypeToWatCode))

  ;; pure flow: classifyWatTypeFamily
  (func $classifyWatTypeFamily (param $p0 i32) (param $p1 i32) (result i32)
    (local $f0 i32)
    (local $f1 i32)
    (local $f2 i32)
    (local $f3 i32)
    (local $f4 i32)
    (local $f5 i32)
    (local $f6 i32)
    (local $f7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $f0 (call $bitIf (call $isFloatName (local.get $p0) (local.get $p1)) (i32.const 3)))
    (local.set $f1 (call $bitIf (call $isDoubleName (local.get $p0) (local.get $p1)) (i32.const 3)))
    (local.set $f2 (call $bitIf (call $isFloat64Name (local.get $p0) (local.get $p1)) (i32.const 3)))
    (local.set $f3 (call $bitIf (call $isFloat32Name (local.get $p0) (local.get $p1)) (i32.const 1)))
    (local.set $f4 (call $bitIf (call $isFloat16Name (local.get $p0) (local.get $p1)) (i32.const 1)))
    (local.set $f5 (call $bitIf (call $isInt64Name (local.get $p0) (local.get $p1)) (i32.const 4)))
    (local.set $f6 (call $bitIf (call $isUInt64Name (local.get $p0) (local.get $p1)) (i32.const 8)))
    (local.set $f7 (call $bitIf (call $isMoneyWatTypeName (local.get $p0) (local.get $p1)) (i32.const 16)))
    (call $addSmall (call $addSmall (call $addSmall (local.get $f0) (local.get $f1)) (call $addSmall (local.get $f2) (local.get $f3))) (call $addSmall (call $addSmall (local.get $f4) (local.get $f5)) (call $addSmall (local.get $f6) (local.get $f7))))
  )
  (export "classifyWatTypeFamily" (func $classifyWatTypeFamily))

  ;; pure flow: isRecordFieldTypeSupportedK3
  (func $isRecordFieldTypeSupportedK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isFloat16Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isFloat32Name (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $code (call $galerinaTypeToWatCode (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $code) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRecordFieldTypeSupportedK3" (func $isRecordFieldTypeSupportedK3))

  ;; pure flow: binaryOpKind
  (func $binaryOpKind (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $a i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
        (if (i32.eq (local.get $c0) (i32.const 43))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $c0) (i32.const 45))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $c0) (i32.const 42))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $c0) (i32.const 47))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (local.get $c0) (i32.const 37))
          (then
            (return (i32.const 5))
          )
        )
        (if (i32.eq (local.get $c0) (i32.const 60))
          (then
            (return (i32.const 6))
          )
        )
        (if (i32.eq (local.get $c0) (i32.const 62))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (local.set $a (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
        (local.set $b (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
        (if (if (result i32) (i32.eq (local.get $a) (i32.const 60)) (then (i32.eq (local.get $b) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 8))
          )
        )
        (if (if (result i32) (i32.eq (local.get $a) (i32.const 62)) (then (i32.eq (local.get $b) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 9))
          )
        )
        (if (if (result i32) (i32.eq (local.get $a) (i32.const 61)) (then (i32.eq (local.get $b) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 10))
          )
        )
        (if (if (result i32) (i32.eq (local.get $a) (i32.const 33)) (then (i32.eq (local.get $b) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 11))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "binaryOpKind" (func $binaryOpKind))

  ;; pure flow: binaryOpToWatOpcodeId
  (func $binaryOpToWatOpcodeId (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $op i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $op (call $binaryOpKind (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $op) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (local.get $op))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.eq (local.get $op) (i32.const 1))
          (then
            (return (i32.const 12))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 2))
          (then
            (return (i32.const 13))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 3))
          (then
            (return (i32.const 14))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 4))
          (then
            (return (i32.const 15))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 10))
          (then
            (return (i32.const 16))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 11))
          (then
            (return (i32.const 17))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 6))
          (then
            (return (i32.const 18))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 7))
          (then
            (return (i32.const 19))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 8))
          (then
            (return (i32.const 20))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 9))
          (then
            (return (i32.const 21))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (if (i32.eq (local.get $op) (i32.const 1))
          (then
            (return (i32.const 22))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 2))
          (then
            (return (i32.const 23))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 3))
          (then
            (return (i32.const 24))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 4))
          (then
            (return (i32.const 25))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 5))
          (then
            (return (i32.const 26))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 10))
          (then
            (return (i32.const 27))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 11))
          (then
            (return (i32.const 28))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 6))
          (then
            (return (i32.const 29))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 7))
          (then
            (return (i32.const 30))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 8))
          (then
            (return (i32.const 31))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 9))
          (then
            (return (i32.const 32))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 3))
      (then
        (if (i32.eq (local.get $op) (i32.const 1))
          (then
            (return (i32.const 33))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 2))
          (then
            (return (i32.const 34))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 3))
          (then
            (return (i32.const 35))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 4))
          (then
            (return (i32.const 36))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 5))
          (then
            (return (i32.const 37))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 10))
          (then
            (return (i32.const 27))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 11))
          (then
            (return (i32.const 28))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 6))
          (then
            (return (i32.const 38))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 7))
          (then
            (return (i32.const 39))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 8))
          (then
            (return (i32.const 40))
          )
        )
        (if (i32.eq (local.get $op) (i32.const 9))
          (then
            (return (i32.const 41))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "binaryOpToWatOpcodeId" (func $binaryOpToWatOpcodeId))

  ;; pure flow: decodeI32TrapReasonCode
  (func $decodeI32TrapReasonCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 0)) (then (i32.le_s (local.get $p0) (i32.const 4))) (else (i32.const 0)))
      (then
        (return (local.get $p0))
      )
    )
    (i32.const -1)
  )
  (export "decodeI32TrapReasonCode" (func $decodeI32TrapReasonCode))

  ;; pure flow: startsWithCallDollarFungi
  (func $startsWithCallDollarFungi (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 230))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 40) (i32.const 99) (i32.const 97) (i32.const 108) (i32.const 108) (i32.const 32) (i32.const 36)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 102) (i32.const 117) (i32.const 110) (i32.const 103) (i32.const 105) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "startsWithCallDollarFungi" (func $startsWithCallDollarFungi))

  ;; pure flow: matchChecked64Helper
  (func $matchChecked64Helper (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $opOff i32)
    (local $isOp i32)
    (local $tyOff i32)
    (local $isTy i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 230))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 99) (i32.const 104) (i32.const 101) (i32.const 99) (i32.const 107) (i32.const 101) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $opOff (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))
    (local.set $isOp (call $orBit (call $orBit (call $eq4 (local.get $p0) (local.get $p1) (local.get $opOff) (i32.const 97) (i32.const 100) (i32.const 100) (i32.const 95)) (call $eq4 (local.get $p0) (local.get $p1) (local.get $opOff) (i32.const 115) (i32.const 117) (i32.const 98) (i32.const 95))) (call $eq4 (local.get $p0) (local.get $p1) (local.get $opOff) (i32.const 109) (i32.const 117) (i32.const 108) (i32.const 95))))
    (if (i32.ne (local.get $isOp) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $tyOff (call $fungi_checked_add_i32 (local.get $opOff) (i32.const 4)))
    (local.set $isTy (call $orBit (call $eq3 (local.get $p0) (local.get $p1) (local.get $tyOff) (i32.const 105) (i32.const 54) (i32.const 52)) (call $eq3 (local.get $p0) (local.get $p1) (local.get $tyOff) (i32.const 117) (i32.const 54) (i32.const 52))))
    (if (i32.ne (local.get $isTy) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $tyOff) (i32.const 3)))
  )
  (export "matchChecked64Helper" (func $matchChecked64Helper))

  ;; pure flow: matchSliceReadI64Helper
  (func $matchSliceReadI64Helper (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 230))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 115) (i32.const 108) (i32.const 105) (i32.const 99) (i32.const 101) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq5 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)) (i32.const 105) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))
  )
  (export "matchSliceReadI64Helper" (func $matchSliceReadI64Helper))

  ;; pure flow: matchAssertFiniteF64Helper
  (func $matchAssertFiniteF64Helper (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 230))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 97) (i32.const 115) (i32.const 115) (i32.const 101) (i32.const 114) (i32.const 116) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 102) (i32.const 105) (i32.const 110) (i32.const 105) (i32.const 116) (i32.const 101) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)) (i32.const 102) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 17)))
  )
  (export "matchAssertFiniteF64Helper" (func $matchAssertFiniteF64Helper))

  ;; pure flow: matchRoundNarrowHelper
  (func $matchRoundNarrowHelper (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $d0 i32)
    (local $d1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 230))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 114) (i32.const 111) (i32.const 117) (i32.const 110) (i32.const 100) (i32.const 95) (i32.const 102)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $d0 (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))))
    (local.set $d1 (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))))
    (if (if (result i32) (i32.eq (local.get $d0) (i32.const 51)) (then (i32.eq (local.get $d1) (i32.const 50))) (else (i32.const 0)))
      (then
        (return (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))))
      )
    )
    (if (if (result i32) (i32.eq (local.get $d0) (i32.const 49)) (then (i32.eq (local.get $d1) (i32.const 54))) (else (i32.const 0)))
      (then
        (return (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))))
      )
    )
    (i32.const 0)
  )
  (export "matchRoundNarrowHelper" (func $matchRoundNarrowHelper))

  ;; pure flow: checkFungiHelperStackType
  (func $checkFungiHelperStackType (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $after i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 220))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $startsWithCallDollarFungi (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $after (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))
    (if (i32.eq (call $matchChecked64Helper (local.get $p0) (local.get $p1) (local.get $after)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $matchSliceReadI64Helper (local.get $p0) (local.get $p1) (local.get $after)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $matchAssertFiniteF64Helper (local.get $p0) (local.get $p1) (local.get $after)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $matchRoundNarrowHelper (local.get $p0) (local.get $p1) (local.get $after)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "checkFungiHelperStackType" (func $checkFungiHelperStackType))

  ;; pure flow: matchHostOptionValF64
  (func $matchHostOptionValF64 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 220))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 111) (i32.const 112) (i32.const 116) (i32.const 105) (i32.const 111) (i32.const 110) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 118) (i32.const 97) (i32.const 108) (i32.const 117) (i32.const 101) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)) (i32.const 102) (i32.const 54) (i32.const 52) (i32.const 95) (i32.const 118) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 19)))
  )
  (export "matchHostOptionValF64" (func $matchHostOptionValF64))

  ;; pure flow: matchHostUnwrapOrF64
  (func $matchHostUnwrapOrF64 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 220))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 117) (i32.const 110) (i32.const 119) (i32.const 114) (i32.const 97) (i32.const 112) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 111) (i32.const 114) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (i32.const 102) (i32.const 54) (i32.const 52) (i32.const 95) (i32.const 118) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16)))
  )
  (export "matchHostUnwrapOrF64" (func $matchHostUnwrapOrF64))

  ;; pure flow: checkHostF64StackType
  (func $checkHostF64StackType (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $after i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 210))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 30)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 40) (i32.const 99) (i32.const 97) (i32.const 108) (i32.const 108) (i32.const 32) (i32.const 36)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 104) (i32.const 111) (i32.const 115) (i32.const 116) (i32.const 95) (i32.const 95) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $after (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))
    (if (i32.eq (call $matchHostOptionValF64 (local.get $p0) (local.get $p1) (local.get $after)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $matchHostUnwrapOrF64 (local.get $p0) (local.get $p1) (local.get $after)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "checkHostF64StackType" (func $checkHostF64StackType))

  ;; pure flow: matchPromoteF32
  (func $matchPromoteF32 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 230))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 40) (i32.const 102) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (i32.const 112) (i32.const 114) (i32.const 111) (i32.const 109) (i32.const 111) (i32.const 116) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)) (i32.const 95) (i32.const 102) (i32.const 51) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16)))
  )
  (export "matchPromoteF32" (func $matchPromoteF32))

  ;; pure flow: isComparisonOpHead
  (func $isComparisonOpHead (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 250))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $a (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (local.set $b (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 101)) (then (i32.eq (local.get $b) (i32.const 113))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 110)) (then (i32.eq (local.get $b) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 108)) (then (i32.eq (local.get $b) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 103)) (then (i32.eq (local.get $b) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 108)) (then (i32.eq (local.get $b) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 103)) (then (i32.eq (local.get $b) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isComparisonOpHead" (func $isComparisonOpHead))

  ;; pure flow: classifyPrefix3
  (func $classifyPrefix3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 102) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 102) (i32.const 51) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 105) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "classifyPrefix3" (func $classifyPrefix3))

  ;; pure flow: watStackTypeCode
  (func $watStackTypeCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $off i32)
    (local $__while_fuel_0 i32)
    (local $h1 i32)
    (local $h2 i32)
    (local $prefixStart i32)
    (local $idx i32)
    (local $__while_fuel_1 i32)
    (local $prefixLen i32)
    (local $opStart i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $off (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $off) (local.get $p1)) (then (i32.eq (call $isAsciiWs (call $unitAt (local.get $p0) (local.get $p1) (local.get $off))) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $off (call $addSmall (local.get $off) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.lt_s (local.get $off) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $off) (i32.const 256))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $off) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $off)) (i32.const 40))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $h1 (call $checkFungiHelperStackType (local.get $p0) (local.get $p1) (local.get $off)))
    (if (i32.ne (local.get $h1) (i32.const 0))
      (then
        (return (local.get $h1))
      )
    )
    (local.set $h2 (call $checkHostF64StackType (local.get $p0) (local.get $p1) (local.get $off)))
    (if (i32.ne (local.get $h2) (i32.const 0))
      (then
        (return (local.get $h2))
      )
    )
    (if (i32.eq (call $matchPromoteF32 (local.get $p0) (local.get $p1) (local.get $off)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (local.set $prefixStart (call $fungi_checked_add_i32 (local.get $off) (i32.const 1)))
    (local.set $idx (local.get $prefixStart))
    (block $while_exit_1
      (loop $while_loop_1
        (br_if $while_exit_1 (i32.eqz (if (result i32) (i32.lt_s (local.get $idx) (local.get $p1)) (then (i32.eq (call $isAsciiLowerOrDigit (call $unitAt (local.get $p0) (local.get $p1) (local.get $idx))) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
        (local.set $idx (call $addSmall (local.get $idx) (i32.const 1)))
        (br $while_loop_1)
      )
    )
    (if (i32.lt_s (local.get $idx) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $idx) (i32.const 256))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $prefixLen (call $fungi_checked_sub_i32 (local.get $idx) (local.get $prefixStart)))
    (if (i32.le_s (local.get $prefixLen) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $idx) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $idx)) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $opStart (call $fungi_checked_add_i32 (local.get $idx) (i32.const 1)))
    (if (i32.ge_s (local.get $opStart) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $isAsciiLowerDigitOrUnderscore (call $unitAt (local.get $p0) (local.get $p1) (local.get $opStart))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isComparisonOpHead (local.get $p0) (local.get $p1) (local.get $opStart)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $prefixLen) (i32.const 3))
      (then
        (return (call $classifyPrefix3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $off) (i32.const 1))))
      )
    )
    (i32.const 1)
  )
  (export "watStackTypeCode" (func $watStackTypeCode))

  ;; pure flow: isSyntheticParamName
  (func $isSyntheticParamName (param $p0 i32) (param $p1 i32) (result i32)
    (local $idx i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $idx (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $idx) (local.get $p1)) (then (i32.eq (call $isAsciiDigit (call $unitAt (local.get $p0) (local.get $p1) (local.get $idx))) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $idx (call $addSmall (local.get $idx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $idx) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSyntheticParamName" (func $isSyntheticParamName))

  ;; pure flow: deriveArenaPages
  (func $deriveArenaPages (param $p0 i32) (param $p1 i32) (result i32)
    (local $num i32)
    (local $rawPages i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 4096000))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $num (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 16)) (i32.const 999)))
    (local.set $rawPages (i32.div_s (local.get $num) (i32.const 1000)))
    (if (i32.lt_s (local.get $rawPages) (i32.const 2))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.gt_s (local.get $rawPages) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $rawPages)
  )
  (export "deriveArenaPages" (func $deriveArenaPages))

  ;; pure flow: admitPositiveBoundK3
  (func $admitPositiveBoundK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "admitPositiveBoundK3" (func $admitPositiveBoundK3))

  ;; pure flow: verifyLoweredExitK3
  (func $verifyLoweredExitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ne (local.get $p0) (i32.const 0)) (then (i32.ne (local.get $p0) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p1) (i32.const 0)) (then (i32.ne (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p2) (i32.const 0)) (then (i32.ne (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p3) (i32.const 0)) (then (i32.ne (local.get $p3) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (local.get $p4) (i32.const -1)) (then (i32.ne (local.get $p4) (i32.const 0))) (else (i32.const 0))) (then (i32.ne (local.get $p4) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "verifyLoweredExitK3" (func $verifyLoweredExitK3))

  ;; pure flow: checkAlignedArenaOffsetK3
  (func $checkAlignedArenaOffsetK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $rem (i32.rem_s (local.get $p0) (i32.const 4)))
    (if (i32.ne (local.get $rem) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "checkAlignedArenaOffsetK3" (func $checkAlignedArenaOffsetK3))

  ;; pure flow: isValidNarrowWidthK3
  (func $isValidNarrowWidthK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isValidNarrowWidthK3" (func $isValidNarrowWidthK3))

)