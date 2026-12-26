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

  ;; pure flow: rtAndK3
  (func $rtAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "rtAndK3" (func $rtAndK3))

  ;; pure flow: rtRangeK3
  (func $rtRangeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "rtRangeK3" (func $rtRangeK3))

  ;; pure flow: rtSameK3
  (func $rtSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rtSameK3" (func $rtSameK3))

  ;; pure flow: rtReferenceK3
  (func $rtReferenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 36))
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
  (export "rtReferenceK3" (func $rtReferenceK3))

  ;; pure flow: rtRequireK3
  (func $rtRequireK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "rtRequireK3" (func $rtRequireK3))

  ;; pure flow: rtAddFitsK3
  (func $rtAddFitsK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $upperLimit i32)
    (local $half i32)
    (local $minimum i32)
    (local $lowerLimit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $upperLimit (call $fungi_checked_sub_i32 (i32.const 2147483647) (local.get $p1)))
        (if (i32.gt_s (local.get $p0) (local.get $upperLimit))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $half (i32.const -1073741824))
        (local.set $minimum (call $fungi_checked_add_i32 (local.get $half) (local.get $half)))
        (local.set $lowerLimit (call $fungi_checked_sub_i32 (local.get $minimum) (local.get $p1)))
        (if (i32.lt_s (local.get $p0) (local.get $lowerLimit))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "rtAddFitsK3" (func $rtAddFitsK3))

  ;; pure flow: rtSubFitsK3
  (func $rtSubFitsK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $upperLimit i32)
    (local $half i32)
    (local $minimum i32)
    (local $lowerLimit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $upperLimit (call $fungi_checked_add_i32 (i32.const 2147483647) (local.get $p1)))
        (if (i32.gt_s (local.get $p0) (local.get $upperLimit))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $half (i32.const -1073741824))
        (local.set $minimum (call $fungi_checked_add_i32 (local.get $half) (local.get $half)))
        (local.set $lowerLimit (call $fungi_checked_add_i32 (local.get $minimum) (local.get $p1)))
        (if (i32.lt_s (local.get $p0) (local.get $lowerLimit))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "rtSubFitsK3" (func $rtSubFitsK3))

  ;; pure flow: rtMulFitsK3
  (func $rtMulFitsK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $half i32)
    (local $minimum i32)
    (local $positiveLimit i32)
    (local $negativeLimit i32)
    (local $mixedLimit i32)
    (local $productLimit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $half (i32.const -1073741824))
    (local.set $minimum (call $fungi_checked_add_i32 (local.get $half) (local.get $half)))
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 0))
          (then
            (local.set $positiveLimit (i32.div_s (i32.const 2147483647) (local.get $p1)))
            (if (i32.gt_s (local.get $p0) (local.get $positiveLimit))
              (then
                (return (i32.const 0))
              )
            )
            (return (i32.const 1))
          )
        )
        (local.set $negativeLimit (i32.div_s (local.get $minimum) (local.get $p0)))
        (if (i32.lt_s (local.get $p1) (local.get $negativeLimit))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $mixedLimit (i32.div_s (local.get $minimum) (local.get $p1)))
        (if (i32.lt_s (local.get $p0) (local.get $mixedLimit))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (local.set $productLimit (i32.div_s (i32.const 2147483647) (local.get $p1)))
    (if (i32.lt_s (local.get $p0) (local.get $productLimit))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "rtMulFitsK3" (func $rtMulFitsK3))

  ;; pure flow: rtAddExactK3
  (func $rtAddExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $leftHigh i32)
    (local $rightHigh i32)
    (local $claimedHigh i32)
    (local $leftLow i32)
    (local $rightLow i32)
    (local $claimedLow i32)
    (local $highSum i32)
    (local $highDifference i32)
    (local $scaled i32)
    (local $lowSum i32)
    (local $lowDifference i32)
    (local $residual i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $leftHigh (i32.div_s (local.get $p0) (i32.const 4)))
    (local.set $rightHigh (i32.div_s (local.get $p1) (i32.const 4)))
    (local.set $claimedHigh (i32.div_s (local.get $p2) (i32.const 4)))
    (local.set $leftLow (i32.rem_s (local.get $p0) (i32.const 4)))
    (local.set $rightLow (i32.rem_s (local.get $p1) (i32.const 4)))
    (local.set $claimedLow (i32.rem_s (local.get $p2) (i32.const 4)))
    (if (i32.lt_s (local.get $leftHigh) (i32.const -536870912))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $leftHigh) (i32.const 536870911))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $rightHigh) (i32.const -536870912))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $rightHigh) (i32.const 536870911))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $claimedHigh) (i32.const -536870912))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $claimedHigh) (i32.const 536870911))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $leftLow) (i32.const -3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $leftLow) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $rightLow) (i32.const -3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $rightLow) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $claimedLow) (i32.const -3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $claimedLow) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $highSum (call $fungi_checked_add_i32 (local.get $leftHigh) (local.get $rightHigh)))
    (local.set $highDifference (call $fungi_checked_sub_i32 (local.get $highSum) (local.get $claimedHigh)))
    (if (i32.lt_s (local.get $highDifference) (i32.const -3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $highDifference) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $scaled (call $fungi_checked_mul_i32 (local.get $highDifference) (i32.const 4)))
    (local.set $lowSum (call $fungi_checked_add_i32 (local.get $leftLow) (local.get $rightLow)))
    (local.set $lowDifference (call $fungi_checked_sub_i32 (local.get $lowSum) (local.get $claimedLow)))
    (local.set $residual (call $fungi_checked_add_i32 (local.get $scaled) (local.get $lowDifference)))
    (if (i32.eq (local.get $residual) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rtAddExactK3" (func $rtAddExactK3))

  ;; pure flow: rtSubExactK3
  (func $rtSubExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $rtAddExactK3 (local.get $p2) (local.get $p1) (local.get $p0))
  )
  (export "rtSubExactK3" (func $rtSubExactK3))

  ;; pure flow: rtMulExactK3
  (func $rtMulExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $positiveQuotient i32)
    (local $positiveRemainder i32)
    (local $negativeQuotient i32)
    (local $negativeRemainder i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (call $rtAddExactK3 (local.get $p2) (local.get $p1) (i32.const 0)))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (local.set $positiveQuotient (i32.div_s (local.get $p2) (local.get $p0)))
        (local.set $positiveRemainder (i32.rem_s (local.get $p2) (local.get $p0)))
        (if (i32.ne (local.get $positiveRemainder) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $positiveQuotient) (local.get $p1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (local.set $negativeQuotient (i32.div_s (local.get $p2) (local.get $p0)))
        (local.set $negativeRemainder (i32.rem_s (local.get $p2) (local.get $p0)))
        (if (i32.ne (local.get $negativeRemainder) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $negativeQuotient) (local.get $p1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "rtMulExactK3" (func $rtMulExactK3))

  ;; pure flow: rtStepK3
  (func $rtStepK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (call $rtAddFitsK3 (local.get $p1) (local.get $p2)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (call $rtSubFitsK3 (local.get $p1) (local.get $p2)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (call $rtMulFitsK3 (local.get $p1) (local.get $p2)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "rtStepK3" (func $rtStepK3))

  ;; pure flow: rtValueK3
  (func $rtValueK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $rtStepK3 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (return (call $rtAddExactK3 (local.get $p1) (local.get $p2) (local.get $p3)))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (call $rtSubExactK3 (local.get $p1) (local.get $p2) (local.get $p3)))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 3))
          (then
            (return (call $rtMulExactK3 (local.get $p1) (local.get $p2) (local.get $p3)))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 4))
          (then
            (if (i32.le_s (local.get $p1) (local.get $p2))
              (then
                (return (call $rtSameK3 (local.get $p1) (local.get $p3)))
              )
            )
            (return (call $rtSameK3 (local.get $p2) (local.get $p3)))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 5))
          (then
            (if (i32.ge_s (local.get $p1) (local.get $p2))
              (then
                (return (call $rtSameK3 (local.get $p1) (local.get $p3)))
              )
            )
            (return (call $rtSameK3 (local.get $p2) (local.get $p3)))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 6))
          (then
            (if (i32.lt_s (local.get $p1) (local.get $p2))
              (then
                (return (call $rtSameK3 (i32.const 1) (local.get $p3)))
              )
            )
            (return (call $rtSameK3 (i32.const -1) (local.get $p3)))
          )
          (else
        (return (i32.const -1))
          )
        )
          )
        )
          )
        )
          )
        )
          )
        )
          )
        )
      )
    )
    (i32.const -1)
  )
  (export "rtValueK3" (func $rtValueK3))

  ;; pure flow: rtGuardK3
  (func $rtGuardK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.gt_s (local.get $p1) (local.get $p3))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ne (local.get $p2) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p3) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.ge_s (local.get $p1) (local.get $p3))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "rtGuardK3" (func $rtGuardK3))

  ;; pure flow: rtSelectK3
  (func $rtSelectK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $rtSameK3 (local.get $p1) (local.get $p3)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (call $rtSameK3 (local.get $p2) (local.get $p3)))
      )
    )
    (i32.const -1)
  )
  (export "rtSelectK3" (func $rtSelectK3))

  ;; pure flow: rtConditionK3
  (func $rtConditionK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 6)
  )
  (export "rtConditionK3" (func $rtConditionK3))

  ;; pure flow: rtPostK3
  (func $rtPostK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const 1)
  )
  (export "rtPostK3" (func $rtPostK3))

  ;; pure flow: rtOutcomeK3
  (func $rtOutcomeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (call $rtSameK3 (i32.const 0) (local.get $p1)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "rtOutcomeK3" (func $rtOutcomeK3))

  ;; pure flow: rtCompareK3
  (func $rtCompareK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $rtOutcomeK3 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (if (i32.eq (call $rtOutcomeK3 (local.get $p2) (local.get $p3)) (i32.const 1))
          (then
            (if (i32.eq (local.get $p0) (i32.const 7))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.eq (local.get $p2) (i32.const 7))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.eq (local.get $p0) (local.get $p2))
              (then
                (return (call $rtSameK3 (local.get $p1) (local.get $p3)))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "rtCompareK3" (func $rtCompareK3))

  ;; pure flow: rtAdvanceK3
  (func $rtAdvanceK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $before i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (local.get $p0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (local.get $p3))
          (then
            (if (i32.eq (local.get $p1) (local.get $p2))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.gt_s (local.get $p1) (local.get $p0))
          (then
            (local.set $before (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
            (if (i32.eq (local.get $before) (local.get $p0))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "rtAdvanceK3" (func $rtAdvanceK3))

  ;; pure flow: rtFinalK3
  (func $rtFinalK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "rtFinalK3" (func $rtFinalK3))

  ;; pure flow: rtActiveK3
  (func $rtActiveK3 (param $p0 i32) (result i32)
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
  (export "rtActiveK3" (func $rtActiveK3))

  ;; pure flow: rtAdmitK3
  (func $rtAdmitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $rtAndK3 (local.get $p0) (call $rtAndK3 (local.get $p1) (call $rtAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "rtAdmitK3" (func $rtAdmitK3))

  ;; pure flow: rtExitK3
  (func $rtExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rtExitK3" (func $rtExitK3))

)