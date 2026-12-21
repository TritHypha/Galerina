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

  ;; pure flow: validateGpuThermalPolicyK3
  (func $validateGpuThermalPolicyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $safeCeilingC i32)
    (local $taperBandC i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 40))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 50))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 15))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $safeCeilingC (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $p2) (local.get $safeCeilingC))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 30))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p3) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $taperBandC (call $fungi_checked_sub_i32 (local.get $p2) (local.get $p3)))
    (if (i32.lt_s (local.get $taperBandC) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateGpuThermalPolicyK3" (func $validateGpuThermalPolicyK3))

  ;; pure flow: evaluateGpuTelemetryK3
  (func $evaluateGpuTelemetryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (result i32)
    (local $policyVerdict i32)
    (local $maxPowerScaled i32)
    (local $boardCapScaled i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p11) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p12) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p12) (i32.const 10000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p11) (local.get $p12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 130))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p7) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p7) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p8) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p9) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p9) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p10) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $policyVerdict (call $validateGpuThermalPolicyK3 (local.get $p3) (local.get $p4) (local.get $p2) (local.get $p1)))
    (if (i32.ne (local.get $policyVerdict) (i32.const 1))
      (then
        (return (local.get $policyVerdict))
      )
    )
    (local.set $maxPowerScaled (call $fungi_checked_mul_i32 (local.get $p6) (i32.const 100)))
    (local.set $boardCapScaled (call $fungi_checked_mul_i32 (local.get $p7) (i32.const 65)))
    (if (i32.gt_s (local.get $maxPowerScaled) (local.get $boardCapScaled))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p9) (i32.const 65))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p10) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p5) (local.get $p6))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p8) (local.get $p9))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "evaluateGpuTelemetryK3" (func $evaluateGpuTelemetryK3))

  ;; pure flow: planGpuDispatchSlice
  (func $planGpuDispatchSlice (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $baseSliceMs i32)
    (local $thermalScalePct i32)
    (local $taperSpan i32)
    (local $remaining i32)
    (local $scaled i32)
    (local $powerScalePct i32)
    (local $powerTaperStartW i32)
    (local $powerSpan i32)
    (local $powerRem i32)
    (local $pScaled i32)
    (local $effectiveScalePct i32)
    (local $plannedMs i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 1000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p7) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p7) (i32.const 20))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 130))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 30))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 34))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $baseSliceMs (local.get $p6))
    (if (i32.gt_s (local.get $baseSliceMs) (local.get $p7))
      (then
        (local.set $baseSliceMs (local.get $p7))
      )
    )
    (local.set $thermalScalePct (i32.const 100))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (local.set $taperSpan (call $fungi_checked_sub_i32 (local.get $p3) (local.get $p2)))
        (local.set $remaining (call $fungi_checked_sub_i32 (local.get $p3) (local.get $p1)))
        (if (i32.ge_s (local.get $taperSpan) (i32.const 1))
          (then
            (local.set $scaled (call $fungi_checked_mul_i32 (local.get $remaining) (i32.const 75)))
            (local.set $thermalScalePct (call $fungi_checked_add_i32 (i32.const 25) (i32.div_s (local.get $scaled) (local.get $taperSpan))))
          )
        )
      )
    )
    (local.set $powerScalePct (i32.const 100))
    (local.set $powerTaperStartW (i32.div_s (call $fungi_checked_mul_i32 (local.get $p5) (i32.const 80)) (i32.const 100)))
    (if (i32.gt_s (local.get $p4) (local.get $powerTaperStartW))
      (then
        (local.set $powerSpan (call $fungi_checked_sub_i32 (local.get $p5) (local.get $powerTaperStartW)))
        (local.set $powerRem (call $fungi_checked_sub_i32 (local.get $p5) (local.get $p4)))
        (if (i32.ge_s (local.get $powerSpan) (i32.const 1))
          (then
            (local.set $pScaled (call $fungi_checked_mul_i32 (local.get $powerRem) (i32.const 50)))
            (local.set $powerScalePct (call $fungi_checked_add_i32 (i32.const 50) (i32.div_s (local.get $pScaled) (local.get $powerSpan))))
          )
        )
        (if (i32.lt_s (local.get $powerSpan) (i32.const 1))
          (then
            (local.set $powerScalePct (i32.const 50))
          )
        )
      )
    )
    (local.set $effectiveScalePct (local.get $thermalScalePct))
    (if (i32.lt_s (local.get $powerScalePct) (local.get $effectiveScalePct))
      (then
        (local.set $effectiveScalePct (local.get $powerScalePct))
      )
    )
    (local.set $plannedMs (i32.div_s (call $fungi_checked_mul_i32 (local.get $baseSliceMs) (local.get $effectiveScalePct)) (i32.const 100)))
    (if (i32.lt_s (local.get $plannedMs) (i32.const 1))
      (then
        (local.set $plannedMs (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $plannedMs) (local.get $baseSliceMs))
      (then
        (local.set $plannedMs (local.get $baseSliceMs))
      )
    )
    (local.get $plannedMs)
  )
  (export "planGpuDispatchSlice" (func $planGpuDispatchSlice))

  ;; pure flow: recommendGpuDutyGapMs
  (func $recommendGpuDutyGapMs (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $extraSpan i32)
    (local $thermalGapMs i32)
    (local $taperSpan i32)
    (local $excess i32)
    (local $scaled i32)
    (local $utilGapMs i32)
    (local $utilTaperStart i32)
    (local $utilSpan i32)
    (local $utilExcess i32)
    (local $uScaled i32)
    (local $gapMs i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p6) (i32.const 5))
      (then
        (return (i32.const 5000))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 5000))
      (then
        (return (i32.const 5000))
      )
    )
    (if (i32.lt_s (local.get $p7) (local.get $p6))
      (then
        (return (i32.const 5000))
      )
    )
    (if (i32.gt_s (local.get $p7) (i32.const 30000))
      (then
        (return (i32.const 5000))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 130))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 30))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 110))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 34))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 115))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p3))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p3))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 100))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 65))
      (then
        (return (local.get $p7))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (local.get $p7))
      )
    )
    (local.set $extraSpan (call $fungi_checked_sub_i32 (local.get $p7) (local.get $p6)))
    (local.set $thermalGapMs (local.get $p6))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (local.set $taperSpan (call $fungi_checked_sub_i32 (local.get $p3) (local.get $p2)))
        (local.set $excess (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p2)))
        (if (i32.ge_s (local.get $taperSpan) (i32.const 1))
          (then
            (local.set $scaled (call $fungi_checked_mul_i32 (local.get $excess) (local.get $extraSpan)))
            (local.set $thermalGapMs (call $fungi_checked_add_i32 (local.get $p6) (i32.div_s (local.get $scaled) (local.get $taperSpan))))
          )
        )
      )
    )
    (local.set $utilGapMs (local.get $p6))
    (local.set $utilTaperStart (i32.div_s (call $fungi_checked_mul_i32 (local.get $p5) (i32.const 75)) (i32.const 100)))
    (if (i32.gt_s (local.get $p4) (local.get $utilTaperStart))
      (then
        (local.set $utilSpan (call $fungi_checked_sub_i32 (local.get $p5) (local.get $utilTaperStart)))
        (local.set $utilExcess (call $fungi_checked_sub_i32 (local.get $p4) (local.get $utilTaperStart)))
        (if (i32.ge_s (local.get $utilSpan) (i32.const 1))
          (then
            (local.set $uScaled (call $fungi_checked_mul_i32 (local.get $utilExcess) (local.get $extraSpan)))
            (local.set $utilGapMs (call $fungi_checked_add_i32 (local.get $p6) (i32.div_s (i32.div_s (local.get $uScaled) (local.get $utilSpan)) (i32.const 2))))
          )
        )
      )
    )
    (local.set $gapMs (local.get $thermalGapMs))
    (if (i32.gt_s (local.get $utilGapMs) (local.get $gapMs))
      (then
        (local.set $gapMs (local.get $utilGapMs))
      )
    )
    (if (i32.lt_s (local.get $gapMs) (local.get $p6))
      (then
        (local.set $gapMs (local.get $p6))
      )
    )
    (if (i32.gt_s (local.get $gapMs) (local.get $p7))
      (then
        (local.set $gapMs (local.get $p7))
      )
    )
    (local.get $gapMs)
  )
  (export "recommendGpuDutyGapMs" (func $recommendGpuDutyGapMs))

  ;; pure flow: admitGpuVramBudget
  (func $admitGpuVramBudget (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $remainingBudget i32)
    (local $availableAboveReserve i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $remainingBudget (call $fungi_checked_sub_i32 (local.get $p2) (local.get $p1)))
    (if (i32.gt_s (local.get $p0) (local.get $remainingBudget))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $availableAboveReserve (call $fungi_checked_sub_i32 (local.get $p3) (local.get $p4)))
    (if (i32.gt_s (local.get $p0) (local.get $availableAboveReserve))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "admitGpuVramBudget" (func $admitGpuVramBudget))

  ;; pure flow: admitGpuCandidateK3
  (func $admitGpuCandidateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (local.get $p2) (i32.const -1))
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
  (export "admitGpuCandidateK3" (func $admitGpuCandidateK3))

  ;; pure flow: auditCourteousComputeK3
  (func $auditCourteousComputeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 50))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 30000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 20))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "auditCourteousComputeK3" (func $auditCourteousComputeK3))

  ;; pure flow: computeEnergyIntensity10uJ
  (func $computeEnergyIntensity10uJ (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $energyTenUj i32)
    (local $intensity i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 20000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $energyTenUj (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (local.set $intensity (i32.div_s (local.get $energyTenUj) (local.get $p2)))
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $intensity) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
      )
    )
    (local.get $intensity)
  )
  (export "computeEnergyIntensity10uJ" (func $computeEnergyIntensity10uJ))

  ;; pure flow: auditOperationalEnergyBudgetK3
  (func $auditOperationalEnergyBudgetK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.eq (local.get $p4) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 2000000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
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
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "auditOperationalEnergyBudgetK3" (func $auditOperationalEnergyBudgetK3))

  ;; pure flow: internalVerdictToK3Wire
  (func $internalVerdictToK3Wire (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -128))
      )
    )
    (i32.const -128)
  )
  (export "internalVerdictToK3Wire" (func $internalVerdictToK3Wire))

  ;; pure flow: k3WireToInternalVerdict
  (func $k3WireToInternalVerdict (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -128))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "k3WireToInternalVerdict" (func $k3WireToInternalVerdict))

)