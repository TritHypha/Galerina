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

  ;; pure flow: kbAndK3
  (func $kbAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "kbAndK3" (func $kbAndK3))

  ;; pure flow: kbRangeK3
  (func $kbRangeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "kbRangeK3" (func $kbRangeK3))

  ;; pure flow: kbSameK3
  (func $kbSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "kbSameK3" (func $kbSameK3))

  ;; pure flow: kbLaneK3
  (func $kbLaneK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $kbSameK3 (i32.const 1) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (call $kbSameK3 (i32.const 0) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (call $kbSameK3 (i32.const -1) (local.get $p2)))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $kbSameK3 (i32.const 1) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -128))
          (then
            (return (call $kbSameK3 (i32.const 0) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (call $kbSameK3 (i32.const -1) (local.get $p2)))
          )
        )
        (return (i32.const -1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "kbLaneK3" (func $kbLaneK3))

  ;; pure flow: kbBitsK3
  (func $kbBitsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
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
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (if (i32.ne (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "kbBitsK3" (func $kbBitsK3))

  ;; pure flow: kbPaddingK3
  (func $kbPaddingK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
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
    (i32.const 1)
  )
  (export "kbPaddingK3" (func $kbPaddingK3))

  ;; pure flow: kbStepK3
  (func $kbStepK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (return (call $kbSameK3 (local.get $p1) (local.get $p3)))
          )
        )
        (return (call $kbSameK3 (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (call $kbSameK3 (local.get $p1) (local.get $p3)))
          )
        )
        (return (call $kbSameK3 (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.ne (local.get $p2) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $kbSameK3 (i32.const -1) (local.get $p3)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (call $kbSameK3 (i32.const 1) (local.get $p3)))
          )
        )
        (return (call $kbSameK3 (i32.const 0) (local.get $p3)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "kbStepK3" (func $kbStepK3))

  ;; pure flow: kbReferenceK3
  (func $kbReferenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 12))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "kbReferenceK3" (func $kbReferenceK3))

  ;; pure flow: kbPlaneK3
  (func $kbPlaneK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 128))
      (then
        (return (call $kbSameK3 (i32.const 16) (local.get $p1)))
      )
    )
    (call $kbSameK3 (i32.const 32) (local.get $p1))
  )
  (export "kbPlaneK3" (func $kbPlaneK3))

  ;; pure flow: kbColumnK3
  (func $kbColumnK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $expectedSmall i32)
    (local $negativeSmall i32)
    (local $expectedLarge i32)
    (local $negativeLarge i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 11))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (local.set $expectedSmall (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 32)))
        (if (i32.ne (local.get $p2) (local.get $expectedSmall))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $negativeSmall (call $fungi_checked_add_i32 (local.get $expectedSmall) (i32.const 16)))
        (return (call $kbSameK3 (local.get $negativeSmall) (local.get $p3)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 32))
      (then
        (local.set $expectedLarge (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 64)))
        (if (i32.ne (local.get $p2) (local.get $expectedLarge))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $negativeLarge (call $fungi_checked_add_i32 (local.get $expectedLarge) (i32.const 32)))
        (return (call $kbSameK3 (local.get $negativeLarge) (local.get $p3)))
      )
    )
    (i32.const -1)
  )
  (export "kbColumnK3" (func $kbColumnK3))

  ;; pure flow: kbSizeK3
  (func $kbSizeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $smallSize i32)
    (local $largeSize i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 12))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 16))
      (then
        (local.set $smallSize (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 32)))
        (return (call $kbSameK3 (local.get $smallSize) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 32))
      (then
        (local.set $largeSize (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 64)))
        (return (call $kbSameK3 (local.get $largeSize) (local.get $p2)))
      )
    )
    (i32.const -1)
  )
  (export "kbSizeK3" (func $kbSizeK3))

  ;; pure flow: kbCustodyK3
  (func $kbCustodyK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
      (else
    (return (i32.const -1))
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "kbCustodyK3" (func $kbCustodyK3))

  ;; pure flow: kbGenerationK3
  (func $kbGenerationK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (call $kbSameK3 (local.get $p0) (local.get $p1))
  )
  (export "kbGenerationK3" (func $kbGenerationK3))

  ;; pure flow: kbPurityK3
  (func $kbPurityK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "kbPurityK3" (func $kbPurityK3))

  ;; pure flow: kbPlanK3
  (func $kbPlanK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 768))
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
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "kbPlanK3" (func $kbPlanK3))

  ;; pure flow: kbModeK3
  (func $kbModeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $kbSameK3 (i32.const 1) (local.get $p2)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.ne (local.get $p1) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $kbSameK3 (i32.const 2) (local.get $p2)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "kbModeK3" (func $kbModeK3))

  ;; pure flow: kbWireK3
  (func $kbWireK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $kbSameK3 (i32.const 1) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (call $kbSameK3 (i32.const -128) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (call $kbSameK3 (i32.const -1) (local.get $p1)))
      )
    )
    (i32.const -1)
  )
  (export "kbWireK3" (func $kbWireK3))

  ;; pure flow: kbCoverageK3
  (func $kbCoverageK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "kbCoverageK3" (func $kbCoverageK3))

  ;; pure flow: kbActiveK3
  (func $kbActiveK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "kbActiveK3" (func $kbActiveK3))

  ;; pure flow: kbAdmitK3
  (func $kbAdmitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $kbAndK3 (local.get $p0) (call $kbAndK3 (local.get $p1) (call $kbAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "kbAdmitK3" (func $kbAdmitK3))

  ;; pure flow: kbExitK3
  (func $kbExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "kbExitK3" (func $kbExitK3))

)