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

  ;; pure flow: gpAddFitsK3
  (func $gpAddFitsK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "gpAddFitsK3" (func $gpAddFitsK3))

  ;; pure flow: gpSubFitsK3
  (func $gpSubFitsK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "gpSubFitsK3" (func $gpSubFitsK3))

  ;; pure flow: gpMulFitsK3
  (func $gpMulFitsK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "gpMulFitsK3" (func $gpMulFitsK3))

  ;; pure flow: gpAddExactK3
  (func $gpAddExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "gpAddExactK3" (func $gpAddExactK3))

  ;; pure flow: gpSubExactK3
  (func $gpSubExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $gpAddExactK3 (local.get $p2) (local.get $p1) (local.get $p0))
  )
  (export "gpSubExactK3" (func $gpSubExactK3))

  ;; pure flow: gpMulExactK3
  (func $gpMulExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (call $gpAddExactK3 (local.get $p2) (local.get $p1) (i32.const 0)))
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
  (export "gpMulExactK3" (func $gpMulExactK3))

  ;; pure flow: gpAndK3
  (func $gpAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "gpAndK3" (func $gpAndK3))

  ;; pure flow: gpEvidenceK3
  (func $gpEvidenceK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "gpEvidenceK3" (func $gpEvidenceK3))

  ;; pure flow: gpShapeK3
  (func $gpShapeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "gpShapeK3" (func $gpShapeK3))

  ;; pure flow: gpReferenceK3
  (func $gpReferenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 40))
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
  (export "gpReferenceK3" (func $gpReferenceK3))

  ;; pure flow: gpIntervalK3
  (func $gpIntervalK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpIntervalK3" (func $gpIntervalK3))

  ;; pure flow: gpMemberK3
  (func $gpMemberK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "gpMemberK3" (func $gpMemberK3))

  ;; pure flow: gpSameK3
  (func $gpSameK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "gpSameK3" (func $gpSameK3))

  ;; pure flow: gpExactK3
  (func $gpExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $gpAddExactK3 (local.get $p1) (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $gpSubExactK3 (local.get $p1) (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $gpMulExactK3 (local.get $p1) (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (if (i32.eq (local.get $p3) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p3) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (if (i32.eq (local.get $p3) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p3) (local.get $p2))
          (then
            (return (i32.const 1))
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
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "gpExactK3" (func $gpExactK3))

  ;; pure flow: gpOverflowK3
  (func $gpOverflowK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (call $gpAddFitsK3 (local.get $p1) (local.get $p2)) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (call $gpSubFitsK3 (local.get $p1) (local.get $p2)) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (call $gpMulFitsK3 (local.get $p1) (local.get $p2)) (i32.const 0))
          (then
            (return (i32.const 1))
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
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "gpOverflowK3" (func $gpOverflowK3))

  ;; pure flow: gpHullK3
  (func $gpHullK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (local.get $p4))
      (then
        (return (call $gpUpperK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p5)))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p4))
      (then
        (return (call $gpUpperK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p5)))
      )
    )
    (if (i32.eq (local.get $p2) (local.get $p4))
      (then
        (return (call $gpUpperK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p5)))
      )
    )
    (if (i32.eq (local.get $p3) (local.get $p4))
      (then
        (return (call $gpUpperK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p5)))
      )
    )
    (i32.const -1)
  )
  (export "gpHullK3" (func $gpHullK3))

  ;; pure flow: gpUpperK3
  (func $gpUpperK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpUpperK3" (func $gpUpperK3))

  ;; pure flow: gpEnsureK3
  (func $gpEnsureK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gpEnsureK3" (func $gpEnsureK3))

  ;; pure flow: gpLengthK3
  (func $gpLengthK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "gpLengthK3" (func $gpLengthK3))

  ;; pure flow: gpBoundsK3
  (func $gpBoundsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gpBoundsK3" (func $gpBoundsK3))

  ;; pure flow: gpEnsureFailureK3
  (func $gpEnsureFailureK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpEnsureFailureK3" (func $gpEnsureFailureK3))

  ;; pure flow: gpBoundsFailureK3
  (func $gpBoundsFailureK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpBoundsFailureK3" (func $gpBoundsFailureK3))

  ;; pure flow: gpCoverageK3
  (func $gpCoverageK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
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
  (export "gpCoverageK3" (func $gpCoverageK3))

  ;; pure flow: gpGuardCountK3
  (func $gpGuardCountK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gpGuardCountK3" (func $gpGuardCountK3))

  ;; pure flow: gpAdmitK3
  (func $gpAdmitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $gpAndK3 (local.get $p0) (call $gpAndK3 (local.get $p1) (call $gpAndK3 (local.get $p2) (call $gpAndK3 (local.get $p3) (local.get $p4)))))
  )
  (export "gpAdmitK3" (func $gpAdmitK3))

  ;; pure flow: gpExitK3
  (func $gpExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpExitK3" (func $gpExitK3))

)