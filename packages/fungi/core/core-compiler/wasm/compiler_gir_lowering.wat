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
    (if (i32.gt_s (local.get $p1) (i32.const 128))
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

  ;; pure flow: eqInt
  (func $eqInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqInt" (func $eqInt))

  ;; pure flow: notBit
  (func $notBit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "notBit" (func $notBit))

  ;; pure flow: andBit
  (func $andBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "andBit" (func $andBit))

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

  ;; pure flow: keepUnless
  (func $keepUnless (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "keepUnless" (func $keepUnless))

  ;; pure flow: subSmall
  (func $subSmall (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1))
  )
  (export "subSmall" (func $subSmall))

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

  ;; pure flow: stepWhile
  (func $stepWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 129))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 129))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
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
  (export "stepWhile" (func $stepWhile))

  ;; pure flow: stepDownWhile
  (func $stepDownWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 128))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 128))
      (then
        (return (local.get $p1))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 1))
  )
  (export "stepDownWhile" (func $stepDownWhile))

  ;; pure flow: eq2
  (func $eq2 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 126))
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
    (i32.const 1)
  )
  (export "eq2" (func $eq2))

  ;; pure flow: eq3
  (func $eq3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 125))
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
    (if (i32.gt_s (local.get $p2) (i32.const 124))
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
    (if (i32.gt_s (local.get $p2) (i32.const 123))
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
    (if (i32.gt_s (local.get $p2) (i32.const 122))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq2 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p7) (local.get $p8)) (i32.const 1))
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
    (if (i32.gt_s (local.get $p2) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p7) (local.get $p8) (local.get $p9)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq7" (func $eq7))

  ;; pure flow: isAsciiSpace
  (func $isAsciiSpace (param $p0 i32) (result i32)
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
    (i32.const 0)
  )
  (export "isAsciiSpace" (func $isAsciiSpace))

  ;; pure flow: isIdentStart
  (func $isIdentStart (param $p0 i32) (result i32)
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
  (export "isIdentStart" (func $isIdentStart))

  ;; pure flow: isIdentPart
  (func $isIdentPart (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isIdentStart (local.get $p0)) (i32.const 1))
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
  (export "isIdentPart" (func $isIdentPart))

  ;; pure flow: isDigitForRadix
  (func $isDigitForRadix (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.eq (local.get $p0) (i32.const 48))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 49))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 55))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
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
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "isDigitForRadix" (func $isDigitForRadix))

  ;; pure flow: typedArrayElementId
  (func $typedArrayElementId (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 56)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 73) (i32.const 110) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 49) (i32.const 54)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 51) (i32.const 50)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (i32.ne (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 51) (i32.const 50)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 54) (i32.const 52)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "typedArrayElementId" (func $typedArrayElementId))

  ;; pure flow: isGenericFlowQualifier
  (func $isGenericFlowQualifier (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 103) (i32.const 101) (i32.const 110) (i32.const 101) (i32.const 114) (i32.const 105) (i32.const 99)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isGenericFlowQualifier" (func $isGenericFlowQualifier))

  ;; pure flow: isFusableTensorOp
  (func $isFusableTensorOp (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 84) (i32.const 101) (i32.const 110) (i32.const 115) (i32.const 111) (i32.const 114) (i32.const 46)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 97) (i32.const 100) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 115) (i32.const 117) (i32.const 98)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 109) (i32.const 117) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 97) (i32.const 98) (i32.const 115)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 11))
      (then
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 114) (i32.const 101) (i32.const 108) (i32.const 117)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 116) (i32.const 97) (i32.const 110) (i32.const 104)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 115) (i32.const 113) (i32.const 114) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 12))
      (then
        (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 115) (i32.const 99) (i32.const 97) (i32.const 108) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 14))
      (then
        (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 115) (i32.const 105) (i32.const 103) (i32.const 109) (i32.const 111) (i32.const 105) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "isFusableTensorOp" (func $isFusableTensorOp))

  ;; pure flow: fusionGroupEligibleK3
  (func $fusionGroupEligibleK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "fusionGroupEligibleK3" (func $fusionGroupEligibleK3))

  ;; pure flow: classifyLazyIteratorOp
  (func $classifyLazyIteratorOp (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 109) (i32.const 97) (i32.const 112)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 116) (i32.const 97) (i32.const 107) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115) (i32.const 107) (i32.const 105) (i32.const 112)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102) (i32.const 105) (i32.const 108) (i32.const 116) (i32.const 101) (i32.const 114)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 114) (i32.const 101) (i32.const 100) (i32.const 117) (i32.const 99) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 6))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102) (i32.const 108) (i32.const 97) (i32.const 116) (i32.const 77) (i32.const 97) (i32.const 112)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 99) (i32.const 111) (i32.const 108) (i32.const 108) (i32.const 101) (i32.const 99) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "classifyLazyIteratorOp" (func $classifyLazyIteratorOp))

  ;; pure flow: isZeroAllocIteratorOp
  (func $isZeroAllocIteratorOp (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 1)) (then (i32.le_s (local.get $p0) (i32.const 4))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isZeroAllocIteratorOp" (func $isZeroAllocIteratorOp))

  ;; pure flow: lazyChainFusableK3
  (func $lazyChainFusableK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lazyChainFusableK3" (func $lazyChainFusableK3))

  ;; pure flow: skipSpaces
  (func $skipSpaces (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $pos i32)
    (local $__while_fuel_0 i32)
    (local $sp i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
      (then
        (return (i32.const 128))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $pos (local.get $p2))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $sp (call $isAsciiSpace (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $pos (call $keepUnless (local.get $pos) (call $addSmall (local.get $i) (i32.const 1)) (local.get $sp)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p1) (local.get $sp)))
        (br $while_loop_0)
      )
    )
    (local.get $pos)
  )
  (export "skipSpaces" (func $skipSpaces))

  ;; pure flow: trimEndSpaces
  (func $trimEndSpaces (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $j i32)
    (local $end i32)
    (local $__while_fuel_0 i32)
    (local $prev i32)
    (local $sp i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (local.set $j (local.get $p1))
    (local.set $end (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.le_s (local.get $j) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $prev (call $subSmall (local.get $j) (i32.const 1)))
        (local.set $sp (call $isAsciiSpace (call $unitAt (local.get $p0) (local.get $p1) (local.get $prev))))
        (local.set $end (call $keepUnless (local.get $end) (local.get $prev) (local.get $sp)))
        (local.set $j (call $stepDownWhile (local.get $j) (local.get $p2) (local.get $sp)))
        (br $while_loop_0)
      )
    )
    (local.get $end)
  )
  (export "trimEndSpaces" (func $trimEndSpaces))

  ;; pure flow: stripProtectedIf
  (func $stripProtectedIf (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 118))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 112) (i32.const 114) (i32.const 111) (i32.const 116) (i32.const 101) (i32.const 99) (i32.const 116)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (i32.const 101) (i32.const 100) (i32.const 32)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))
  )
  (export "stripProtectedIf" (func $stripProtectedIf))

  ;; pure flow: stripRedactedIf
  (func $stripRedactedIf (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 119))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 114) (i32.const 101) (i32.const 100) (i32.const 97) (i32.const 99) (i32.const 116)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (i32.const 101) (i32.const 100) (i32.const 32)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))
  )
  (export "stripRedactedIf" (func $stripRedactedIf))

  ;; pure flow: stripUnsafeIf
  (func $stripUnsafeIf (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 121))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $eq7 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 117) (i32.const 110) (i32.const 115) (i32.const 97) (i32.const 102) (i32.const 101) (i32.const 32)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))
  )
  (export "stripUnsafeIf" (func $stripUnsafeIf))

  ;; pure flow: stripSafeIf
  (func $stripSafeIf (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 123))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ne (call $eq5 (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 115) (i32.const 97) (i32.const 102) (i32.const 101) (i32.const 32)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))
  )
  (export "stripSafeIf" (func $stripSafeIf))

  ;; pure flow: scanIdentEnd
  (func $scanIdentEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $end i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
      (then
        (return (i32.const 128))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $end (local.get $p2))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $isIdentPart (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $end (call $keepUnless (local.get $end) (call $addSmall (local.get $i) (i32.const 1)) (local.get $ok)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p1) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (local.get $end)
  )
  (export "scanIdentEnd" (func $scanIdentEnd))

  ;; pure flow: stripQualifiers
  (func $stripQualifiers (param $p0 i32) (param $p1 i32) (result i32)
    (local $q0 i32)
    (local $q1 i32)
    (local $q2 i32)
    (local $q3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $q0 (call $skipSpaces (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $q1 (call $stripProtectedIf (local.get $p0) (local.get $p1) (local.get $q0)))
    (local.set $q2 (call $stripRedactedIf (local.get $p0) (local.get $p1) (local.get $q1)))
    (local.set $q3 (call $stripUnsafeIf (local.get $p0) (local.get $p1) (local.get $q2)))
    (call $stripSafeIf (local.get $p0) (local.get $p1) (local.get $q3))
  )
  (export "stripQualifiers" (func $stripQualifiers))

  ;; pure flow: numericBaseTypeStart
  (func $numericBaseTypeStart (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ch i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (call $stripQualifiers (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $pos) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $pos) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $pos) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ch (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)))
    (if (i32.ne (call $isIdentStart (local.get $ch)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $pos)
  )
  (export "numericBaseTypeStart" (func $numericBaseTypeStart))

  ;; pure flow: numericBaseTypeEnd
  (func $numericBaseTypeEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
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
    (if (i32.ge_s (local.get $p2) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (call $scanIdentEnd (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
  )
  (export "numericBaseTypeEnd" (func $numericBaseTypeEnd))

  ;; pure flow: classifyNumericScalarTier
  (func $classifyNumericScalarTier (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 54) (i32.const 52)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 85) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 54) (i32.const 52)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 68) (i32.const 101) (i32.const 99) (i32.const 105) (i32.const 109) (i32.const 97) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.ne (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 51) (i32.const 50)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 49) (i32.const 54)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "classifyNumericScalarTier" (func $classifyNumericScalarTier))

  ;; pure flow: isFastTierUnlowerable
  (func $isFastTierUnlowerable (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 1)) (then (i32.le_s (local.get $p0) (i32.const 5))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isFastTierUnlowerable" (func $isFastTierUnlowerable))

  ;; pure flow: isSyncTierUnlowerableSignature
  (func $isSyncTierUnlowerableSignature (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSyncTierUnlowerableSignature" (func $isSyncTierUnlowerableSignature))

  ;; pure flow: detectIntRadix
  (func $detectIntRadix (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 48))
      (then
        (return (i32.const 10))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 120)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 88))))
      (then
        (return (i32.const 16))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 111)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 79))))
      (then
        (return (i32.const 8))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 98)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 66))))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 10)
  )
  (export "detectIntRadix" (func $detectIntRadix))

  ;; pure flow: validateIntLiteralSyntax
  (func $validateIntLiteralSyntax (param $p0 i32) (param $p1 i32) (result i32)
    (local $s0 i32)
    (local $end i32)
    (local $first i32)
    (local $isSign i32)
    (local $neg i32)
    (local $start i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $headCount i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $cu i32)
    (local $isNonSep i32)
    (local $take1 i32)
    (local $take0 i32)
    (local $radix i32)
    (local $hasPrefix i32)
    (local $seen i32)
    (local $digits i32)
    (local $bad i32)
    (local $j i32)
    (local $__while_fuel_1 i32)
    (local $isPrefixChar i32)
    (local $isDigitPos i32)
    (local $validDig i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $s0 (call $skipSpaces (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $end (call $trimEndSpaces (local.get $p0) (local.get $p1) (local.get $s0)))
    (if (i32.ge_s (local.get $s0) (local.get $end))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $first (call $unitAt (local.get $p0) (local.get $p1) (local.get $s0)))
    (local.set $isSign (call $orBit (call $eqInt (local.get $first) (i32.const 43)) (call $eqInt (local.get $first) (i32.const 45))))
    (local.set $neg (call $eqInt (local.get $first) (i32.const 45)))
    (local.set $start (call $keepUnless (local.get $s0) (call $skipSpaces (local.get $p0) (local.get $p1) (call $addSmall (local.get $s0) (i32.const 1))) (local.get $isSign)))
    (if (i32.ge_s (local.get $start) (local.get $end))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $c0 (i32.const -1))
    (local.set $c1 (i32.const -1))
    (local.set $headCount (i32.const 0))
    (local.set $i (local.get $start))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $end)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $isNonSep (call $notBit (call $eqInt (local.get $cu) (i32.const 95))))
        (local.set $take1 (call $andBit (local.get $isNonSep) (call $eqInt (local.get $headCount) (i32.const 1))))
        (local.set $take0 (call $andBit (local.get $isNonSep) (call $eqInt (local.get $headCount) (i32.const 0))))
        (local.set $c1 (call $keepUnless (local.get $c1) (local.get $cu) (local.get $take1)))
        (local.set $headCount (call $keepUnless (local.get $headCount) (i32.const 2) (local.get $take1)))
        (local.set $c0 (call $keepUnless (local.get $c0) (local.get $cu) (local.get $take0)))
        (local.set $headCount (call $keepUnless (local.get $headCount) (i32.const 1) (local.get $take0)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $end) (call $notBit (call $eqInt (local.get $headCount) (i32.const 2)))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $c0) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $radix (call $detectIntRadix (local.get $c0) (local.get $c1)))
    (local.set $hasPrefix (call $notBit (call $eqInt (local.get $radix) (i32.const 10))))
    (local.set $seen (i32.const 0))
    (local.set $digits (i32.const 0))
    (local.set $bad (i32.const 0))
    (local.set $j (local.get $start))
    (block $while_exit_1
      (loop $while_loop_1
        (br_if $while_exit_1 (i32.ge_s (local.get $j) (local.get $end)))
        (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
        (local.set $cu (call $unitAt (local.get $p0) (local.get $p1) (local.get $j)))
        (local.set $isNonSep (call $notBit (call $eqInt (local.get $cu) (i32.const 95))))
        (local.set $isPrefixChar (call $andBit (local.get $isNonSep) (call $andBit (local.get $hasPrefix) (call $orBit (call $eqInt (local.get $seen) (i32.const 0)) (call $eqInt (local.get $seen) (i32.const 1))))))
        (local.set $isDigitPos (call $andBit (local.get $isNonSep) (call $notBit (local.get $isPrefixChar))))
        (local.set $validDig (call $isDigitForRadix (local.get $cu) (local.get $radix)))
        (local.set $bad (call $orBit (local.get $bad) (call $andBit (local.get $isDigitPos) (call $notBit (local.get $validDig)))))
        (local.set $seen (call $keepUnless (local.get $seen) (call $addSmall (local.get $seen) (i32.const 1)) (local.get $isPrefixChar)))
        (local.set $digits (call $keepUnless (local.get $digits) (call $addSmall (local.get $digits) (i32.const 1)) (local.get $isDigitPos)))
        (local.set $j (call $stepWhile (local.get $j) (local.get $end) (call $notBit (local.get $bad))))
        (br $while_loop_1)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $digits) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $radix) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $radix) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $neg) (i32.const 1))
      (then
        (return (call $fungi_checked_sub_i32 (i32.const 0) (local.get $radix)))
      )
    )
    (local.get $radix)
  )
  (export "validateIntLiteralSyntax" (func $validateIntLiteralSyntax))

)