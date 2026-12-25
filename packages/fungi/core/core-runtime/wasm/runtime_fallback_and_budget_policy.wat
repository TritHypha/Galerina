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
  (func $fungi_checked_mul_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.mul (local.get $a) (local.get $b)))
    ;; no type is wider than i64 → detect overflow by dividing the product back; nested if guards a!=0.
    (if (i64.ne (local.get $a) (i64.const 0))
      (then (if (i64.ne (i64.div_s (local.get $r) (local.get $a)) (local.get $b)) (then unreachable))))
    (local.get $r))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: isAdmittedTritWidthV1K3
  (func $isAdmittedTritWidthV1K3 (param $p0 i32) (result i32)
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 64))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 256))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isAdmittedTritWidthV1K3" (func $isAdmittedTritWidthV1K3))

  ;; pure flow: classifyTargetSkipCode
  (func $classifyTargetSkipCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 17))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p1) (i32.const 2))))
      (then
        (return (i32.const 17))
      )
    )
    (if (i32.ne (call $isAdmittedTritWidthV1K3 (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 12))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i32.eq (local.get $p4) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 16))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 15))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p5) (i32.const 6)) (then (i32.const 1)) (else (i32.eq (local.get $p5) (i32.const 7))))
      (then
        (return (local.get $p5))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p5) (i32.const 3)) (then (i32.const 1)) (else (i32.eq (local.get $p5) (i32.const 4)))) (then (i32.const 1)) (else (i32.eq (local.get $p5) (i32.const 5)))) (then (i32.const 1)) (else (i32.eq (local.get $p5) (i32.const 8))))
      (then
        (return (local.get $p5))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.ne (local.get $p7) (i32.const 1))
      (then
        (if (if (result i32) (i32.eq (local.get $p5) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p5) (i32.const 2))))
          (then
            (return (local.get $p5))
          )
        )
        (return (i32.const 17))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 0))
      (then
        (return (local.get $p5))
      )
    )
    (i32.const 0)
  )
  (export "classifyTargetSkipCode" (func $classifyTargetSkipCode))

  ;; pure flow: isFallbackEligibleSkipK3
  (func $isFallbackEligibleSkipK3 (param $p0 i32) (result i32)
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 17))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isFallbackEligibleSkipK3" (func $isFallbackEligibleSkipK3))

  ;; pure flow: isTerminalSkipK3
  (func $isTerminalSkipK3 (param $p0 i32) (result i32)
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 17))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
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
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 15))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 17))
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
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isTerminalSkipK3" (func $isTerminalSkipK3))

  ;; pure flow: attemptBudgetReasonCode
  (func $attemptBudgetReasonCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (if (result i32) (i32.le_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.le_s (local.get $p1) (i32.const 0))))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.lt_s (local.get $p3) (i32.const 0))))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "attemptBudgetReasonCode" (func $attemptBudgetReasonCode))

  ;; pure flow: attemptBudgetVerdictK3
  (func $attemptBudgetVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $code i32)
    (local.set $code (call $attemptBudgetReasonCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $code) (i32.const 1))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $code) (i32.const 2))
      (then
        (return (i32.const -1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "attemptBudgetVerdictK3" (func $attemptBudgetVerdictK3))

  ;; pure flow: overheadReportStatusCode
  (func $overheadReportStatusCode (param $p0 i32) (param $p1 i32) (param $p2 i64) (result i32)
    (if (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.eq (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "overheadReportStatusCode" (func $overheadReportStatusCode))

  ;; pure flow: overheadPermilleI64
  (func $overheadPermilleI64 (param $p0 i64) (param $p1 i64) (result i64)
    (if (if (result i32) (i64.lt_s (local.get $p0) (i64.const 0)) (then (i32.const 1)) (else (i64.le_s (local.get $p1) (i64.const 0))))
      (then
        (return (i64.const 0))
      )
    )
    (i64.div_s (call $fungi_checked_mul_i64 (local.get $p0) (i64.const 1000)) (local.get $p1))
  )
  (export "overheadPermilleI64" (func $overheadPermilleI64))

  ;; pure flow: streamBackpressurePolicyVerdictK3
  (func $streamBackpressurePolicyVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p1) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (local.get $p2) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (local.get $p3) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p4) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p4) (i32.const 2))))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "streamBackpressurePolicyVerdictK3" (func $streamBackpressurePolicyVerdictK3))

  ;; pure flow: streamBackpressureDecisionCode
  (func $streamBackpressureDecisionCode (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (param $p4 i64) (param $p5 i64) (param $p6 i64) (param $p7 i64) (param $p8 i32) (result i32)
    (if (if (result i32) (i32.ne (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p1) (i32.const 1))))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i64.lt_s (local.get $p2) (i64.const 0)) (then (i32.const 1)) (else (i64.lt_s (local.get $p4) (i64.const 0)))) (then (i32.const 1)) (else (i64.lt_s (local.get $p6) (i64.const 0))))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i64.le_s (local.get $p3) (i64.const 0)) (then (i32.const 1)) (else (i64.le_s (local.get $p5) (i64.const 0)))) (then (i32.const 1)) (else (i64.le_s (local.get $p7) (i64.const 0))))
      (then
        (return (i32.const 2))
      )
    )
    (if (i64.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 2))
      )
    )
    (if (i64.gt_s (call $fungi_checked_add_i64 (local.get $p4) (i64.const 1)) (local.get $p5))
      (then
        (if (i32.eq (local.get $p8) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
    )
    (if (i64.gt_s (call $fungi_checked_add_i64 (local.get $p6) (local.get $p2)) (local.get $p7))
      (then
        (if (i32.eq (local.get $p8) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "streamBackpressureDecisionCode" (func $streamBackpressureDecisionCode))

  ;; pure flow: memoryPolicyVerdictK3
  (func $memoryPolicyVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p4)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p5)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p1) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (local.get $p2) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (local.get $p3) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p4) (i32.const 0)))) (then (i32.const 1)) (else (i32.ne (local.get $p5) (i32.const 0))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "memoryPolicyVerdictK3" (func $memoryPolicyVerdictK3))

  ;; pure flow: memoryAllocationVerdictK3
  (func $memoryAllocationVerdictK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i64.lt_s (local.get $p1) (i64.const 0)) (then (i32.const 1)) (else (i64.le_s (local.get $p2) (i64.const 0)))) (then (i32.const 1)) (else (i64.le_s (local.get $p3) (i64.const 0)))) (then (i32.const 1)) (else (i64.le_s (local.get $p4) (i64.const 0))))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p2) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (call $fungi_checked_add_i64 (local.get $p1) (local.get $p2)) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "memoryAllocationVerdictK3" (func $memoryAllocationVerdictK3))

  ;; pure flow: nodeHostAdapterVerdictK3
  (func $nodeHostAdapterVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p4)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p5)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 18))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (local.get $p1) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p2) (i32.const 0)))) (then (i32.const 1)) (else (i32.ne (local.get $p3) (i32.const 0))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p4) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p5) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "nodeHostAdapterVerdictK3" (func $nodeHostAdapterVerdictK3))

  ;; pure flow: resourceBudgetCpuWallVerdictK3
  (func $resourceBudgetCpuWallVerdictK3 (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i32)
    (if (if (result i32) (if (result i32) (i64.le_s (local.get $p0) (i64.const 0)) (then (i32.const 1)) (else (i64.le_s (local.get $p1) (i64.const 0)))) (then (i32.const 1)) (else (i64.le_s (local.get $p2) (i64.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (call $fungi_checked_mul_i64 (local.get $p1) (local.get $p2)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "resourceBudgetCpuWallVerdictK3" (func $resourceBudgetCpuWallVerdictK3))

)