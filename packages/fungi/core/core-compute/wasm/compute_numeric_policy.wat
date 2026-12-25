(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_add_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $r)) (i64.xor (local.get $b) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: positiveBudgetVerdictK3
  (func $positiveBudgetVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i64.le_s (local.get $p2) (i64.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "positiveBudgetVerdictK3" (func $positiveBudgetVerdictK3))

  ;; pure flow: nonNegativeBytesVerdictK3
  (func $nonNegativeBytesVerdictK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.lt_s (local.get $p1) (i64.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "nonNegativeBytesVerdictK3" (func $nonNegativeBytesVerdictK3))

  ;; pure flow: canAccumulateBytesK3
  (func $canAccumulateBytesK3 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    (local $sum i64)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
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
    (if (i64.le_s (local.get $p4) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $sum (call $fungi_checked_add_i64 (local.get $p2) (local.get $p3)))
    (if (i64.gt_s (local.get $sum) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $sum) (call $fungi_checked_sub_i64 (i64.const 0) (local.get $p4)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "canAccumulateBytesK3" (func $canAccumulateBytesK3))

  ;; pure flow: accumulateBytesI64
  (func $accumulateBytesI64 (param $p0 i64) (param $p1 i64) (result i64)
    (call $fungi_checked_add_i64 (local.get $p0) (local.get $p1))
  )
  (export "accumulateBytesI64" (func $accumulateBytesI64))

  ;; pure flow: nonNegativeInt64VerdictK3
  (func $nonNegativeInt64VerdictK3 (param $p0 i32) (param $p1 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "nonNegativeInt64VerdictK3" (func $nonNegativeInt64VerdictK3))

  ;; pure flow: positiveInt64VerdictK3
  (func $positiveInt64VerdictK3 (param $p0 i32) (param $p1 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "positiveInt64VerdictK3" (func $positiveInt64VerdictK3))

  ;; pure flow: dimensionsRankMatchK3
  (func $dimensionsRankMatchK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p3) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "dimensionsRankMatchK3" (func $dimensionsRankMatchK3))

  ;; pure flow: memoryLimitNumericCode
  (func $memoryLimitNumericCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i64) (param $p4 i64) (param $p5 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i64.gt_s (local.get $p3) (local.get $p4))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "memoryLimitNumericCode" (func $memoryLimitNumericCode))

  ;; pure flow: gpuKindInterestK3
  (func $gpuKindInterestK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 2)) (then (i32.le_s (local.get $p0) (i32.const 7))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpuKindInterestK3" (func $gpuKindInterestK3))

  ;; pure flow: gpuKindMixedPrecisionK3
  (func $gpuKindMixedPrecisionK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpuKindMixedPrecisionK3" (func $gpuKindMixedPrecisionK3))

  ;; pure flow: gpuOpThresholdK3
  (func $gpuOpThresholdK3 (param $p0 i32) (param $p1 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.ge_s (local.get $p1) (i64.const 10000))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpuOpThresholdK3" (func $gpuOpThresholdK3))

  ;; pure flow: gpuMemoryThresholdK3
  (func $gpuMemoryThresholdK3 (param $p0 i32) (param $p1 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.ge_s (local.get $p1) (i64.const 512))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gpuMemoryThresholdK3" (func $gpuMemoryThresholdK3))

  ;; pure flow: gpuMinMemoryMbI64
  (func $gpuMinMemoryMbI64 (param $p0 i64) (result i64)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const 0))
      )
    )
    (local.get $p0)
  )
  (export "gpuMinMemoryMbI64" (func $gpuMinMemoryMbI64))

  ;; pure flow: opticalTopologyTriggerK3
  (func $opticalTopologyTriggerK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "opticalTopologyTriggerK3" (func $opticalTopologyTriggerK3))

  ;; pure flow: opticalHighBandwidthTriggerK3
  (func $opticalHighBandwidthTriggerK3 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i32) (param $p4 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i64.ge_s (local.get $p2) (i64.const 1024))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i64.ge_s (local.get $p4) (i64.const 67108864))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "opticalHighBandwidthTriggerK3" (func $opticalHighBandwidthTriggerK3))

  ;; pure flow: opticalDataMovementTriggerK3
  (func $opticalDataMovementTriggerK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 7))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i64.ge_s (local.get $p4) (i64.const 10000))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "opticalDataMovementTriggerK3" (func $opticalDataMovementTriggerK3))

  ;; pure flow: specialistSensitivityAllowRankK3
  (func $specialistSensitivityAllowRankK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "specialistSensitivityAllowRankK3" (func $specialistSensitivityAllowRankK3))

  ;; pure flow: holdDepthExceededK3
  (func $holdDepthExceededK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "holdDepthExceededK3" (func $holdDepthExceededK3))

  ;; pure flow: isAdmittedTritWidthV1K3
  (func $isAdmittedTritWidthV1K3 (param $p0 i32) (param $p1 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.eq (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.eq (local.get $p1) (i64.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.eq (local.get $p1) (i64.const 64))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.eq (local.get $p1) (i64.const 256))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAdmittedTritWidthV1K3" (func $isAdmittedTritWidthV1K3))

  ;; pure flow: rd0855BudgetExhaustedK3
  (func $rd0855BudgetExhaustedK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.ge_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rd0855BudgetExhaustedK3" (func $rd0855BudgetExhaustedK3))

  ;; pure flow: rd0855ResourceLimitExceededK3
  (func $rd0855ResourceLimitExceededK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rd0855ResourceLimitExceededK3" (func $rd0855ResourceLimitExceededK3))

  ;; pure flow: rd0855ProposedTierGateCode
  (func $rd0855ProposedTierGateCode (param $p0 i32) (param $p1 i32) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (call $isAdmittedTritWidthV1K3 (local.get $p1) (local.get $p2)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ne (call $isAdmittedTritWidthV1K3 (local.get $p1) (local.get $p2)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "rd0855ProposedTierGateCode" (func $rd0855ProposedTierGateCode))

  ;; pure flow: rd0855K3TierDecisionCode
  (func $rd0855K3TierDecisionCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i64.ne (local.get $p4) (i64.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 4)
  )
  (export "rd0855K3TierDecisionCode" (func $rd0855K3TierDecisionCode))

  ;; pure flow: rd0855BinaryTierDecisionCode
  (func $rd0855BinaryTierDecisionCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 2))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 6)
  )
  (export "rd0855BinaryTierDecisionCode" (func $rd0855BinaryTierDecisionCode))

)