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

  ;; pure flow: eq8
  (func $eq8 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p7) (local.get $p8) (local.get $p9) (local.get $p10)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq8" (func $eq8))

  ;; pure flow: girSchemaVersionK3
  (func $girSchemaVersionK3 (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102) (i32.const 117) (i32.const 110) (i32.const 103) (i32.const 105) (i32.const 46) (i32.const 103) (i32.const 105)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 114) (i32.const 46) (i32.const 118) (i32.const 49)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "girSchemaVersionK3" (func $girSchemaVersionK3))

  ;; pure flow: loweringSchemaVersionId
  (func $loweringSchemaVersionId (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 17))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102) (i32.const 117) (i32.const 110) (i32.const 103) (i32.const 105) (i32.const 46)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 12))
      (then
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 103) (i32.const 105) (i32.const 114) (i32.const 46) (i32.const 118) (i32.const 49)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 119) (i32.const 97) (i32.const 116) (i32.const 46) (i32.const 118) (i32.const 49)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 13))
      (then
        (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 109) (i32.const 111) (i32.const 110) (i32.const 111)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 46) (i32.const 118) (i32.const 49)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 15))
      (then
        (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 102) (i32.const 117) (i32.const 115) (i32.const 105) (i32.const 111) (i32.const 110)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 46) (i32.const 118) (i32.const 49)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 17))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 108) (i32.const 111) (i32.const 119) (i32.const 101) (i32.const 114) (i32.const 105) (i32.const 110) (i32.const 103)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 46) (i32.const 118) (i32.const 49)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "loweringSchemaVersionId" (func $loweringSchemaVersionId))

  ;; pure flow: classifyGirExprKind
  (func $classifyGirExprKind (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 13))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 99) (i32.const 97) (i32.const 108) (i32.const 108) (i32.const 69) (i32.const 120) (i32.const 112) (i32.const 114)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 105) (i32.const 100) (i32.const 101) (i32.const 110) (i32.const 116) (i32.const 105) (i32.const 102) (i32.const 105)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101) (i32.const 114)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 13))
      (then
        (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 76) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 114) (i32.const 97) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115) (i32.const 116) (i32.const 114) (i32.const 105) (i32.const 110) (i32.const 103)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 110) (i32.const 117) (i32.const 109) (i32.const 98) (i32.const 101) (i32.const 114)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "classifyGirExprKind" (func $classifyGirExprKind))

  ;; pure flow: classifyFlowDeclKind
  (func $classifyFlowDeclKind (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102) (i32.const 108) (i32.const 111) (i32.const 119) (i32.const 68) (i32.const 101) (i32.const 99) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 12))
      (then
        (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 112) (i32.const 117) (i32.const 114) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 119) (i32.const 68) (i32.const 101) (i32.const 99) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 14))
      (then
        (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115) (i32.const 101) (i32.const 99) (i32.const 117) (i32.const 114) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 119) (i32.const 68) (i32.const 101) (i32.const 99) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 15))
      (then
        (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 103) (i32.const 117) (i32.const 97) (i32.const 114) (i32.const 100) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 7) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 119) (i32.const 68) (i32.const 101) (i32.const 99) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 103) (i32.const 111) (i32.const 118) (i32.const 101) (i32.const 114) (i32.const 110) (i32.const 101) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 119) (i32.const 68) (i32.const 101) (i32.const 99) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "classifyFlowDeclKind" (func $classifyFlowDeclKind))

  ;; pure flow: classifyGovernedSecureFloor
  (func $classifyGovernedSecureFloor (param $p0 i32) (param $p1 i32) (result i32)
    (local $d i32)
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
    (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 102) (i32.const 108) (i32.const 111) (i32.const 111) (i32.const 114) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $d (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (i32.eq (local.get $d) (i32.const 49))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $d) (i32.const 50))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $d) (i32.const 51))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $d) (i32.const 52))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "classifyGovernedSecureFloor" (func $classifyGovernedSecureFloor))

  ;; pure flow: validateFlowPosture
  (func $validateFlowPosture (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 1))))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 1))))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 4))
          )
        )
        (if (if (result i32) (i32.lt_s (local.get $p3) (i32.const 1)) (then (i32.const 1)) (else (i32.gt_s (local.get $p3) (i32.const 4))))
          (then
            (return (i32.const -2))
          )
        )
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "validateFlowPosture" (func $validateFlowPosture))

  ;; pure flow: effectToCapabilityId
  (func $effectToCapabilityId (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 101) (i32.const 109) (i32.const 97) (i32.const 105) (i32.const 108) (i32.const 46) (i32.const 115) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 110) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 11))
      (then
        (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 97) (i32.const 117) (i32.const 100) (i32.const 105) (i32.const 116) (i32.const 46)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 6) (i32.const 119) (i32.const 114) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 12))
      (then
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 97) (i32.const 105) (i32.const 46) (i32.const 105) (i32.const 110) (i32.const 102) (i32.const 101) (i32.const 114)) (i32.const 1))
          (then
            (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101) (i32.const 110) (i32.const 99) (i32.const 101)) (i32.const 1))
              (then
                (return (i32.const 6))
              )
            )
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115) (i32.const 116) (i32.const 111) (i32.const 114) (i32.const 97) (i32.const 103) (i32.const 101) (i32.const 46)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 13))
      (then
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100) (i32.const 97) (i32.const 116) (i32.const 97) (i32.const 98) (i32.const 97) (i32.const 115) (i32.const 101)) (i32.const 1))
          (then
            (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 46) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100)) (i32.const 1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 115) (i32.const 116) (i32.const 111) (i32.const 114) (i32.const 97) (i32.const 103) (i32.const 101) (i32.const 46)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 119) (i32.const 114) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 8))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 14))
      (then
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 100) (i32.const 97) (i32.const 116) (i32.const 97) (i32.const 98) (i32.const 97) (i32.const 115) (i32.const 101)) (i32.const 1))
          (then
            (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 46) (i32.const 119) (i32.const 114) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 105) (i32.const 110) (i32.const 102) (i32.const 101) (i32.const 114) (i32.const 101) (i32.const 110) (i32.const 99)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101) (i32.const 46) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 11))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 15))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 110) (i32.const 101) (i32.const 116) (i32.const 119) (i32.const 111) (i32.const 114) (i32.const 107) (i32.const 46)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 105) (i32.const 110) (i32.const 98) (i32.const 111)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 117) (i32.const 110) (i32.const 100)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 110) (i32.const 101) (i32.const 116) (i32.const 119) (i32.const 111) (i32.const 114) (i32.const 107) (i32.const 46)) (i32.const 1))
          (then
            (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 111) (i32.const 117) (i32.const 116) (i32.const 98) (i32.const 111) (i32.const 117) (i32.const 110) (i32.const 100)) (i32.const 1))
              (then
                (return (i32.const 4))
              )
            )
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 105) (i32.const 110) (i32.const 102) (i32.const 101) (i32.const 114) (i32.const 101) (i32.const 110) (i32.const 99)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 101) (i32.const 46) (i32.const 105) (i32.const 110) (i32.const 118) (i32.const 111) (i32.const 107) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 10))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "effectToCapabilityId" (func $effectToCapabilityId))

  ;; pure flow: girEffectEnvelopeK3
  (func $girEffectEnvelopeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "girEffectEnvelopeK3" (func $girEffectEnvelopeK3))

  ;; pure flow: girProofVerdictK3
  (func $girProofVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "girProofVerdictK3" (func $girProofVerdictK3))

  ;; pure flow: isPhotonicFloatElement
  (func $isPhotonicFloatElement (param $p0 i32) (param $p1 i32) (result i32)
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
        (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 70) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 1))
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
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 49) (i32.const 54)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 51) (i32.const 50)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "isPhotonicFloatElement" (func $isPhotonicFloatElement))

  ;; pure flow: girTensorCompatMask
  (func $girTensorCompatMask (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $floatOrQuant i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $b2 i32)
    (local $b3 i32)
    (local $b4 i32)
    (local $s1 i32)
    (local $s2 i32)
    (local $s3 i32)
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
    (local.set $floatOrQuant (call $orBit (local.get $p0) (local.get $p1)))
    (local.set $b0 (call $bitIf (call $andBit (local.get $p0) (local.get $p2)) (i32.const 1)))
    (local.set $b1 (call $bitIf (call $andBit (local.get $floatOrQuant) (local.get $p2)) (i32.const 2)))
    (local.set $b2 (call $bitIf (call $andBit (local.get $p0) (local.get $p2)) (i32.const 4)))
    (local.set $b3 (call $bitIf (call $andBit (local.get $floatOrQuant) (local.get $p3)) (i32.const 8)))
    (local.set $b4 (call $bitIf (call $andBit (local.get $p3) (local.get $p0)) (i32.const 16)))
    (local.set $s1 (call $addSmall (local.get $b0) (local.get $b1)))
    (local.set $s2 (call $addSmall (local.get $s1) (local.get $b2)))
    (local.set $s3 (call $addSmall (local.get $s2) (local.get $b3)))
    (call $addSmall (local.get $s3) (local.get $b4))
  )
  (export "girTensorCompatMask" (func $girTensorCompatMask))

  ;; pure flow: girTargetAffinityMode
  (func $girTargetAffinityMode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ne (local.get $p0) (i32.const 0)) (then (i32.ne (local.get $p0) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p2) (i32.const 0)) (then (i32.ne (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.gt_s (local.get $p1) (i32.const 0)) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (local.get $p0) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 0)) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "girTargetAffinityMode" (func $girTargetAffinityMode))

  ;; pure flow: classifyFaultSignal
  (func $classifyFaultSignal (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 15))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 18))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 111) (i32.const 110) (i32.const 95)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 15))
      (then
        (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 100) (i32.const 101) (i32.const 110) (i32.const 105) (i32.const 97) (i32.const 108)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 95) (i32.const 102) (i32.const 97) (i32.const 117) (i32.const 108) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (if (i32.ne (call $eq6 (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 116) (i32.const 105) (i32.const 109) (i32.const 101) (i32.const 111) (i32.const 117)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 116))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 95) (i32.const 102) (i32.const 97) (i32.const 117) (i32.const 108) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 17))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 114) (i32.const 111) (i32.const 116) (i32.const 97) (i32.const 116) (i32.const 105) (i32.const 111) (i32.const 110)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 95) (i32.const 102) (i32.const 97) (i32.const 117) (i32.const 108) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 18))
      (then
        (if (i32.ne (call $eq8 (local.get $p0) (local.get $p1) (i32.const 3) (i32.const 115) (i32.const 117) (i32.const 98) (i32.const 115) (i32.const 116) (i32.const 114) (i32.const 97) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 101))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 95) (i32.const 102) (i32.const 97) (i32.const 117) (i32.const 108) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "classifyFaultSignal" (func $classifyFaultSignal))

  ;; pure flow: coerceFaultActionId
  (func $coerceFaultActionId (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 3))
      (then
        (if (if (result i32) (i32.eq (call $eq3 (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 108) (i32.const 111) (i32.const 103)) (i32.const 1)) (then (i32.eq (local.get $p0) (i32.const 2))) (else (i32.const 0)))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 4))
      (then
        (if (i32.eq (call $eq4 (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 104) (i32.const 97) (i32.const 108) (i32.const 116)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 5))
      (then
        (if (i32.eq (call $eq5 (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 114) (i32.const 101) (i32.const 116) (i32.const 114) (i32.const 121)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 8))
      (then
        (if (i32.eq (call $eq8 (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 102) (i32.const 97) (i32.const 108) (i32.const 108) (i32.const 98) (i32.const 97) (i32.const 99) (i32.const 107)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 10))
      (then
        (if (i32.ne (call $eq8 (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 113) (i32.const 117) (i32.const 97) (i32.const 114) (i32.const 97) (i32.const 110) (i32.const 116) (i32.const 105)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eq2 (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 110) (i32.const 101)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "coerceFaultActionId" (func $coerceFaultActionId))

  ;; pure flow: validateGirProgramInvariantsK3
  (func $validateGirProgramInvariantsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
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
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateGirProgramInvariantsK3" (func $validateGirProgramInvariantsK3))

  ;; pure flow: validateWasmImportStringK3
  (func $validateWasmImportStringK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $isColon i32)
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
    (local.set $i (i32.const 0))
    (local.set $found (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $isColon (call $eqInt (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (i32.const 58)))
        (local.set $found (call $orBit (local.get $found) (local.get $isColon)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p1) (call $notBit (local.get $found))))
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
  (export "validateWasmImportStringK3" (func $validateWasmImportStringK3))

)