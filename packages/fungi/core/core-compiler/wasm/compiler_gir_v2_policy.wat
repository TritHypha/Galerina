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

  ;; pure flow: girSchemaVersionClass
  (func $girSchemaVersionClass (param $p0 i32) (param $p1 i32) (result i32)
    (local $verChar i32)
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
    (if (i32.ne (call $eq3 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 114) (i32.const 46) (i32.const 118)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $verChar (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)))
    (if (i32.eq (local.get $verChar) (i32.const 49))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $verChar) (i32.const 50))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "girSchemaVersionClass" (func $girSchemaVersionClass))

  ;; pure flow: girDualSchemaVersionK3
  (func $girDualSchemaVersionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $cls i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $cls (call $girSchemaVersionClass (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $cls) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $cls) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $cls) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "girDualSchemaVersionK3" (func $girDualSchemaVersionK3))

  ;; pure flow: girV2StrictSchemaVersionK3
  (func $girV2StrictSchemaVersionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $cls i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $cls (call $girSchemaVersionClass (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $cls) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $cls) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "girV2StrictSchemaVersionK3" (func $girV2StrictSchemaVersionK3))

  ;; pure flow: isRegionCapOpcode
  (func $isRegionCapOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (i32.gt_s (local.get $p1) (i32.const 11)) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 114) (i32.const 101) (i32.const 103) (i32.const 105) (i32.const 111) (i32.const 110)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 8)) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 99) (i32.const 97) (i32.const 112) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 9)) (then (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115) (i32.const 99) (i32.const 114) (i32.const 117) (i32.const 98)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isRegionCapOpcode" (func $isRegionCapOpcode))

  ;; pure flow: isK3ControlOpcode
  (func $isK3ControlOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 7)) (then (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 107) (i32.const 51) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 8)) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 101) (i32.const 120) (i32.const 105) (i32.const 116)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 15)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115) (i32.const 101) (i32.const 108) (i32.const 101) (i32.const 99) (i32.const 116) (i32.const 46) (i32.const 112)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 117) (i32.const 114) (i32.const 101)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 15)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 109) (i32.const 97) (i32.const 116) (i32.const 99) (i32.const 104) (i32.const 46) (i32.const 98) (i32.const 121)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 116) (i32.const 101) (i32.const 115)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 16)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 108) (i32.const 111) (i32.const 111) (i32.const 112) (i32.const 46) (i32.const 98) (i32.const 111) (i32.const 117)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 110) (i32.const 100) (i32.const 101) (i32.const 100)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isK3ControlOpcode" (func $isK3ControlOpcode))

  ;; pure flow: isRefinedArithBitopsOpcode
  (func $isRefinedArithBitopsOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 8)) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105) (i32.const 51) (i32.const 50) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 8)) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 105) (i32.const 54) (i32.const 52) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 10)) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 98) (i32.const 105) (i32.const 116) (i32.const 51) (i32.const 50) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 10)) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 99) (i32.const 111) (i32.const 100) (i32.const 101) (i32.const 99) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 12)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 99) (i32.const 97) (i32.const 112) (i32.const 109) (i32.const 97) (i32.const 115) (i32.const 107) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 16)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115) (i32.const 108) (i32.const 105) (i32.const 99) (i32.const 101) (i32.const 46) (i32.const 101) (i32.const 113)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 117) (i32.const 97) (i32.const 108) (i32.const 115)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isRefinedArithBitopsOpcode" (func $isRefinedArithBitopsOpcode))

  ;; pure flow: isCtPqOpcode
  (func $isCtPqOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 7)) (then (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 99) (i32.const 116) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 13)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 112) (i32.const 111) (i32.const 114) (i32.const 116) (i32.const 46) (i32.const 99) (i32.const 97) (i32.const 108)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 108))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 15)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115) (i32.const 108) (i32.const 105) (i32.const 99) (i32.const 101) (i32.const 46) (i32.const 99) (i32.const 116)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 95) (i32.const 101) (i32.const 113)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.gt_s (local.get $p1) (i32.const 16)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 97) (i32.const 114) (i32.const 114) (i32.const 97) (i32.const 121) (i32.const 46) (i32.const 102) (i32.const 105)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 120) (i32.const 101) (i32.const 100) (i32.const 95)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isCtPqOpcode" (func $isCtPqOpcode))

  ;; pure flow: isBudgetHwOpcode
  (func $isBudgetHwOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (i32.gt_s (local.get $p1) (i32.const 11)) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 98) (i32.const 117) (i32.const 100) (i32.const 103) (i32.const 101) (i32.const 116)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBudgetHwOpcode" (func $isBudgetHwOpcode))

  ;; pure flow: isSimdHwOpcode
  (func $isSimdHwOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (i32.gt_s (local.get $p1) (i32.const 14)) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115) (i32.const 105) (i32.const 109) (i32.const 100) (i32.const 46) (i32.const 118)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 49) (i32.const 50) (i32.const 56) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.gt_s (local.get $p1) (i32.const 14)) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 115) (i32.const 105) (i32.const 109) (i32.const 100) (i32.const 46) (i32.const 118)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 10) (i32.const 50) (i32.const 53) (i32.const 54) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p1) (i32.const 19)) (then (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 104) (i32.const 119) (i32.const 46) (i32.const 115) (i32.const 104) (i32.const 97) (i32.const 50) (i32.const 53)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 54) (i32.const 95) (i32.const 114) (i32.const 111) (i32.const 117) (i32.const 110)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 18)) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSimdHwOpcode" (func $isSimdHwOpcode))

  ;; pure flow: isLinkTableOpcode
  (func $isLinkTableOpcode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 9)) (then (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 108) (i32.const 105) (i32.const 110) (i32.const 107) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLinkTableOpcode" (func $isLinkTableOpcode))

  ;; pure flow: classifyGirV2OpcodeFamily
  (func $classifyGirV2OpcodeFamily (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eq4 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 103) (i32.const 105) (i32.const 114) (i32.const 46)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isRegionCapOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isK3ControlOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isRefinedArithBitopsOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isCtPqOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isBudgetHwOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $isSimdHwOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $isLinkTableOpcode (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const 0)
  )
  (export "classifyGirV2OpcodeFamily" (func $classifyGirV2OpcodeFamily))

  ;; pure flow: validateGirV2NodeFamilyK3
  (func $validateGirV2NodeFamilyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p3) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p3) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (local.get $p4) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p4) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "validateGirV2NodeFamilyK3" (func $validateGirV2NodeFamilyK3))

  ;; pure flow: validateBudgetEnvelopeK3
  (func $validateBudgetEnvelopeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1073741824))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 120))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 125))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 130))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 60000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateBudgetEnvelopeK3" (func $validateBudgetEnvelopeK3))

  ;; pure flow: validateBudgetPresenceK3
  (func $validateBudgetPresenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "validateBudgetPresenceK3" (func $validateBudgetPresenceK3))

  ;; pure flow: validateUpgradeEligibilityK3
  (func $validateUpgradeEligibilityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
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
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "validateUpgradeEligibilityK3" (func $validateUpgradeEligibilityK3))

  ;; pure flow: validateUpgradePreservationK3
  (func $validateUpgradePreservationK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateUpgradePreservationK3" (func $validateUpgradePreservationK3))

  ;; pure flow: validateDowngradeEligibilityK3
  (func $validateDowngradeEligibilityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateDowngradeEligibilityK3" (func $validateDowngradeEligibilityK3))

  ;; pure flow: validateGirV2ProgramInvariantsK3
  (func $validateGirV2ProgramInvariantsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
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
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p7) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateGirV2ProgramInvariantsK3" (func $validateGirV2ProgramInvariantsK3))

)