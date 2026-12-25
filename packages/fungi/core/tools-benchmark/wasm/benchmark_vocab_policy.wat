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
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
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

  ;; pure flow: isValidRange
  (func $isValidRange (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isValidRange" (func $isValidRange))

  ;; pure flow: eq3
  (func $eq3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq3" (func $eq3))

  ;; pure flow: eq4
  (func $eq4 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq4" (func $eq4))

  ;; pure flow: eq5
  (func $eq5 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq5" (func $eq5))

  ;; pure flow: eq6
  (func $eq6 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq6" (func $eq6))

  ;; pure flow: eq7
  (func $eq7 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (local.get $p8))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq7" (func $eq7))

  ;; pure flow: eq8
  (func $eq8 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (local.get $p8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (local.get $p9))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq8" (func $eq8))

  ;; pure flow: eq9
  (func $eq9 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (local.get $p8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (local.get $p9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)) (local.get $p10))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq9" (func $eq9))

  ;; pure flow: classifyOsFamilyCode
  (func $classifyOsFamilyCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 108) (i32.const 105) (i32.const 110) (i32.const 117) (i32.const 120)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 100) (i32.const 97) (i32.const 114) (i32.const 119) (i32.const 105) (i32.const 110)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 119) (i32.const 105) (i32.const 110) (i32.const 51) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 99) (i32.const 121) (i32.const 103) (i32.const 119) (i32.const 105) (i32.const 110)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 110) (i32.const 100) (i32.const 114) (i32.const 111) (i32.const 105) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 102) (i32.const 114) (i32.const 101) (i32.const 101) (i32.const 98) (i32.const 115) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 111) (i32.const 112) (i32.const 101) (i32.const 110) (i32.const 98) (i32.const 115) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 110) (i32.const 101) (i32.const 116) (i32.const 98) (i32.const 115) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 105) (i32.const 120)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 117) (i32.const 110) (i32.const 111) (i32.const 115)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 104) (i32.const 97) (i32.const 105) (i32.const 107) (i32.const 117)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "classifyOsFamilyCode" (func $classifyOsFamilyCode))

  ;; pure flow: classifyArchCode
  (func $classifyArchCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 120) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 114) (i32.const 109) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 114) (i32.const 109)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 105) (i32.const 97) (i32.const 51) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 114) (i32.const 105) (i32.const 115) (i32.const 99) (i32.const 118) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 112) (i32.const 112) (i32.const 99) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 51) (i32.const 57) (i32.const 48) (i32.const 120)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 108) (i32.const 111) (i32.const 111) (i32.const 110) (i32.const 103) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 105) (i32.const 112) (i32.const 115)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 105) (i32.const 112) (i32.const 115) (i32.const 101) (i32.const 108)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 112) (i32.const 112) (i32.const 99)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 51) (i32.const 57) (i32.const 48)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 0)
  )
  (export "classifyArchCode" (func $classifyArchCode))

  ;; pure flow: classifyIsaByArchCode
  (func $classifyIsaByArchCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $archCode i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $archCode (call $classifyArchCode (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $archCode) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $archCode) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $archCode) (i32.const 2))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $archCode) (i32.const 3))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "classifyIsaByArchCode" (func $classifyIsaByArchCode))

  ;; pure flow: classifyVectorFeatureFlagCode
  (func $classifyVectorFeatureFlagCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 115) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 115) (i32.const 101) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 112) (i32.const 110) (i32.const 105)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 115) (i32.const 101) (i32.const 51)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 115) (i32.const 115) (i32.const 101) (i32.const 51)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 115) (i32.const 101) (i32.const 52) (i32.const 95) (i32.const 49)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 115) (i32.const 101) (i32.const 52) (i32.const 95) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 118) (i32.const 120)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 118) (i32.const 120) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 118) (i32.const 120) (i32.const 53) (i32.const 49) (i32.const 50) (i32.const 102)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 115) (i32.const 105) (i32.const 109) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 110) (i32.const 101) (i32.const 111) (i32.const 110)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 118) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 118) (i32.const 101) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 0)
  )
  (export "classifyVectorFeatureFlagCode" (func $classifyVectorFeatureFlagCode))

  ;; pure flow: eqBit
  (func $eqBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqBit" (func $eqBit))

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

  ;; pure flow: nextSearchIdx
  (func $nextSearchIdx (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "nextSearchIdx" (func $nextSearchIdx))

  ;; pure flow: containsEquals
  (func $containsEquals (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $h i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $h (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)) (i32.const 61)))
        (local.set $hit (call $keepUnless (local.get $hit) (i32.const 1) (local.get $h)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (local.get $h)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "containsEquals" (func $containsEquals))

  ;; pure flow: classifyCliFlagCode
  (func $classifyCliFlagCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $containsEquals (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 108) (i32.const 105) (i32.const 118) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 97) (i32.const 112) (i32.const 112) (i32.const 108) (i32.const 121)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq9 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 110) (i32.const 101) (i32.const 116) (i32.const 119) (i32.const 111) (i32.const 114) (i32.const 107)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 115) (i32.const 116) (i32.const 114) (i32.const 101) (i32.const 115) (i32.const 115)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq8 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 115) (i32.const 117) (i32.const 98) (i32.const 109) (i32.const 105) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 112) (i32.const 114) (i32.const 111) (i32.const 98) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 108) (i32.const 105) (i32.const 103) (i32.const 104) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 102) (i32.const 117) (i32.const 108) (i32.const 108)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 106) (i32.const 115) (i32.const 111) (i32.const 110)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 115) (i32.const 97) (i32.const 118) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (local.get $p1) (i32.const 45) (i32.const 45) (i32.const 111) (i32.const 117) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 45))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 13)
  )
  (export "classifyCliFlagCode" (func $classifyCliFlagCode))

)