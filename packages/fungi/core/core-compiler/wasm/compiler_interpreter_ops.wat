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

  ;; pure flow: eq3
  (func $eq3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq3" (func $eq3))

  ;; pure flow: eq4
  (func $eq4 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq4" (func $eq4))

  ;; pure flow: eq5
  (func $eq5 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq5" (func $eq5))

  ;; pure flow: eq6
  (func $eq6 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq6" (func $eq6))

  ;; pure flow: eq7
  (func $eq7 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eq7" (func $eq7))

  ;; pure flow: dispatchTagId
  (func $dispatchTagId (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 3)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 7))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (i32.const 105) (i32.const 110) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (i32.const 102) (i32.const 108) (i32.const 111) (i32.const 97) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (i32.const 115) (i32.const 116) (i32.const 114) (i32.const 105) (i32.const 110) (i32.const 103)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (i32.const 98) (i32.const 111) (i32.const 111) (i32.const 108)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (i32.const 105) (i32.const 110) (i32.const 116) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (i32.const 117) (i32.const 105) (i32.const 110) (i32.const 116) (i32.const 54) (i32.const 52)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $eq7 (local.get $p0) (i32.const 100) (i32.const 101) (i32.const 99) (i32.const 105) (i32.const 109) (i32.const 97) (i32.const 108)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (i32.const 114) (i32.const 101) (i32.const 99) (i32.const 111) (i32.const 114) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (i32.const 108) (i32.const 105) (i32.const 115) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (i32.const 0)
  )
  (export "dispatchTagId" (func $dispatchTagId))

  ;; pure flow: dispatchOpId
  (func $dispatchOpId (param $p0 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (local.set $c0 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)))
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
            (return (i32.const 8))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (local.set $c0 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)))
        (local.set $c1 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)))
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 60)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 7))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 62)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 9))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 61)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 10))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 33)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
          (then
            (return (i32.const 11))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 38)) (then (i32.eq (local.get $c1) (i32.const 38))) (else (i32.const 0)))
          (then
            (return (i32.const 12))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 124)) (then (i32.eq (local.get $c1) (i32.const 124))) (else (i32.const 0)))
          (then
            (return (i32.const 13))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 111)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0)))
          (then
            (return (i32.const 13))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq3 (local.get $p0) (i32.const 97) (i32.const 110) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 0)
  )
  (export "dispatchOpId" (func $dispatchOpId))

  ;; pure flow: packDispatchKey
  (func $packDispatchKey (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 15))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 15))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 15))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 256)) (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 16))) (local.get $p2))
  )
  (export "packDispatchKey" (func $packDispatchKey))

  ;; pure flow: maxTaggedInt
  (func $maxTaggedInt (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 1073741823)
  )
  (export "maxTaggedInt" (func $maxTaggedInt))

  ;; pure flow: minTaggedInt
  (func $minTaggedInt (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const -1073741824)
  )
  (export "minTaggedInt" (func $minTaggedInt))

  ;; pure flow: fitsTaggedIntK3
  (func $fitsTaggedIntK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1073741824))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1073741823))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "fitsTaggedIntK3" (func $fitsTaggedIntK3))

  ;; pure flow: tagIntSigned
  (func $tagIntSigned (param $p0 i32) (result i32)
    (local $doubled i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1073741824))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1073741823))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $doubled (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)))
    (call $fungi_checked_add_i32 (local.get $doubled) (i32.const 1))
  )
  (export "tagIntSigned" (func $tagIntSigned))

  ;; pure flow: isTaggedIntK3
  (func $isTaggedIntK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (i32.rem_s (local.get $p0) (i32.const 2)) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isTaggedIntK3" (func $isTaggedIntK3))

  ;; pure flow: untagInt
  (func $untagInt (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.div_s (local.get $p0) (i32.const 2)))
      )
    )
    (if (i32.eq (i32.rem_s (local.get $p0) (i32.const 2)) (i32.const 0))
      (then
        (return (i32.div_s (local.get $p0) (i32.const 2)))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const -2147483647))
      (then
        (return (i32.const -1073741824))
      )
    )
    (i32.div_s (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 1)) (i32.const 2))
  )
  (export "untagInt" (func $untagInt))

  ;; pure flow: bytecodeOpValidK3
  (func $bytecodeOpValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 1)) (then (i32.le_s (local.get $p0) (i32.const 3))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 10)) (then (i32.le_s (local.get $p0) (i32.const 14))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 20)) (then (i32.le_s (local.get $p0) (i32.const 25))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 30)) (then (i32.le_s (local.get $p0) (i32.const 33))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 40)) (then (i32.const 1)) (else (i32.eq (local.get $p0) (i32.const 41))))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 50)) (then (i32.const 1)) (else (i32.eq (local.get $p0) (i32.const 60)))) (then (i32.const 1)) (else (i32.eq (local.get $p0) (i32.const 99))))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bytecodeOpValidK3" (func $bytecodeOpValidK3))

  ;; pure flow: bytecodeOpArity
  (func $bytecodeOpArity (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 1)) (then (i32.le_s (local.get $p0) (i32.const 3))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 40)) (then (i32.const 1)) (else (i32.eq (local.get $p0) (i32.const 41))))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 50))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $bytecodeOpValidK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "bytecodeOpArity" (func $bytecodeOpArity))

  ;; pure flow: bytecodeBinopFromStr
  (func $bytecodeBinopFromStr (param $p0 i32) (result i32)
    (local $oid i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $oid (call $dispatchOpId (local.get $p0)))
    (if (i32.eq (local.get $oid) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 2))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 3))
      (then
        (return (i32.const 12))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 4))
      (then
        (return (i32.const 13))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 5))
      (then
        (return (i32.const 14))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 6))
      (then
        (return (i32.const 20))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 7))
      (then
        (return (i32.const 21))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 8))
      (then
        (return (i32.const 22))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 9))
      (then
        (return (i32.const 23))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 10))
      (then
        (return (i32.const 24))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 11))
      (then
        (return (i32.const 25))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 12))
      (then
        (return (i32.const 30))
      )
    )
    (if (i32.eq (local.get $oid) (i32.const 13))
      (then
        (return (i32.const 31))
      )
    )
    (i32.const 0)
  )
  (export "bytecodeBinopFromStr" (func $bytecodeBinopFromStr))

  ;; pure flow: bytecodeCmpOp
  (func $bytecodeCmpOp (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 20))
      (then
        (if (i32.lt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 21))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 22))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 23))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 24))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 25))
      (then
        (if (i32.ne (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "bytecodeCmpOp" (func $bytecodeCmpOp))

  ;; pure flow: bytecodeLogicOp
  (func $bytecodeLogicOp (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 30))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (return (local.get $p1))
          )
        )
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 31))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (local.get $p1))
          )
        )
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "bytecodeLogicOp" (func $bytecodeLogicOp))

  ;; pure flow: bytecodeBackEdgeGateK3
  (func $bytecodeBackEdgeGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p0) (local.get $p1)) (then (i32.gt_s (local.get $p2) (local.get $p3))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "bytecodeBackEdgeGateK3" (func $bytecodeBackEdgeGateK3))

  ;; pure flow: bytecodeIntTypeValidK3
  (func $bytecodeIntTypeValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eq3 (local.get $p0) (i32.const 73) (i32.const 110) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 56)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 49) (i32.const 54)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq5 (local.get $p0) (i32.const 73) (i32.const 110) (i32.const 116) (i32.const 51) (i32.const 50)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (i32.const 66) (i32.const 111) (i32.const 111) (i32.const 108)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eq4 (local.get $p0) (i32.const 66) (i32.const 121) (i32.const 116) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bytecodeIntTypeValidK3" (func $bytecodeIntTypeValidK3))

  ;; pure flow: bytecodeFlowKindValidK3
  (func $bytecodeFlowKindValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 102)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 68))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 108))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 112)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 70))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 68))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 11)) (i32.const 108))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 14))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 115)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 70))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 68))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 11)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 12)) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 13)) (i32.const 108))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 15))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 103)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 70))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 11)) (i32.const 68))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 12)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 13)) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 14)) (i32.const 108))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "bytecodeFlowKindValidK3" (func $bytecodeFlowKindValidK3))

  ;; pure flow: registerOpcodeCode
  (func $registerOpcodeCode (param $p0 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (local.set $c0 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)))
        (local.set $c1 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)))
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 69)) (then (i32.eq (local.get $c1) (i32.const 81))) (else (i32.const 0)))
          (then
            (return (i32.const 11))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 76)) (then (i32.eq (local.get $c1) (i32.const 84))) (else (i32.const 0)))
          (then
            (return (i32.const 13))
          )
        )
        (if (if (result i32) (i32.eq (local.get $c0) (i32.const 71)) (then (i32.eq (local.get $c1) (i32.const 84))) (else (i32.const 0)))
          (then
            (return (i32.const 15))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 65) (i32.const 68) (i32.const 68)) (i32.const 1))
          (then
            (return (i32.const 6))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 83) (i32.const 85) (i32.const 66)) (i32.const 1))
          (then
            (return (i32.const 7))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 77) (i32.const 85) (i32.const 76)) (i32.const 1))
          (then
            (return (i32.const 8))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 68) (i32.const 73) (i32.const 86)) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 77) (i32.const 79) (i32.const 68)) (i32.const 1))
          (then
            (return (i32.const 10))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 78) (i32.const 69) (i32.const 81)) (i32.const 1))
          (then
            (return (i32.const 12))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 76) (i32.const 84) (i32.const 69)) (i32.const 1))
          (then
            (return (i32.const 14))
          )
        )
        (if (i32.eq (call $eq3 (local.get $p0) (i32.const 71) (i32.const 84) (i32.const 69)) (i32.const 1))
          (then
            (return (i32.const 16))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (call $eq4 (local.get $p0) (i32.const 67) (i32.const 65) (i32.const 76) (i32.const 76)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (call $eq4 (local.get $p0) (i32.const 74) (i32.const 85) (i32.const 77) (i32.const 80)) (i32.const 1))
          (then
            (return (i32.const 17))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eq6 (local.get $p0) (i32.const 82) (i32.const 69) (i32.const 84) (i32.const 85) (i32.const 82) (i32.const 78)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 76)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 79))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 68))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 95))) (else (i32.const 0)))
          (then
            (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 67)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 79))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 78))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 83))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 84))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 76)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 79))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 67))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 76))) (else (i32.const 0)))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const 0))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 83)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 84))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 79))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 82))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 69))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 76))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 79))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 67))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 76))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 65)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 85))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 68))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 73))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 84))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 87))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 82))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 73))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 84))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 69))) (else (i32.const 0)))
          (then
            (return (i32.const 20))
          )
        )
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 85)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 78))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 82))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 69))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 67))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 72))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 66))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 76))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 69))) (else (i32.const 0)))
          (then
            (return (i32.const 21))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 74)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 85))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 77))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 80))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 73))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 70))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 70))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 76))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 11)) (i32.const 83))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 12)) (i32.const 69))) (else (i32.const 0)))
          (then
            (return (i32.const 18))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 15))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 67)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 80))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 66))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 73))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 76))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 73))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 84))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 9)) (i32.const 89))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 11)) (i32.const 67))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 12)) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 13)) (i32.const 76))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 14)) (i32.const 76))) (else (i32.const 0)))
          (then
            (return (i32.const 19))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "registerOpcodeCode" (func $registerOpcodeCode))

  ;; pure flow: nestedFlowFailurePropagationK3
  (func $nestedFlowFailurePropagationK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p1) (i32.const 1)) (then (i32.le_s (local.get $p1) (i32.const 8))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "nestedFlowFailurePropagationK3" (func $nestedFlowFailurePropagationK3))

  ;; pure flow: flowGovernedPathRequiredK3
  (func $flowGovernedPathRequiredK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "flowGovernedPathRequiredK3" (func $flowGovernedPathRequiredK3))

)