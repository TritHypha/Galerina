(module
  (memory 2 2048)
  (export "memory" (memory 0))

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

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "conditionVerdictK3" (func $conditionVerdictK3))

  ;; pure flow: isK3Verdict
  (func $isK3Verdict (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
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
  (export "isK3Verdict" (func $isK3Verdict))

  ;; pure flow: notK3
  (func $notK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "notK3" (func $notK3))

  ;; pure flow: andK3
  (func $andK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
  (export "andK3" (func $andK3))

  ;; pure flow: orK3
  (func $orK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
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
    (i32.const -1)
  )
  (export "orK3" (func $orK3))

  ;; pure flow: ggufExtensionViolationK3
  (func $ggufExtensionViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $andK3 (local.get $p0) (call $notK3 (local.get $p1)))
  )
  (export "ggufExtensionViolationK3" (func $ggufExtensionViolationK3))

  ;; pure flow: ternaryTargetViolationK3
  (func $ternaryTargetViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $andK3 (local.get $p0) (call $notK3 (local.get $p1)))
  )
  (export "ternaryTargetViolationK3" (func $ternaryTargetViolationK3))

  ;; pure flow: unsupportedMemberViolationK3
  (func $unsupportedMemberViolationK3 (param $p0 i32) (result i32)
    (call $notK3 (local.get $p0))
  )
  (export "unsupportedMemberViolationK3" (func $unsupportedMemberViolationK3))

  ;; pure flow: kernelUnsupportedViolationK3
  (func $kernelUnsupportedViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $andK3 (call $notK3 (local.get $p0)) (call $notK3 (local.get $p1)))
  )
  (export "kernelUnsupportedViolationK3" (func $kernelUnsupportedViolationK3))

  ;; pure flow: reviewPlanOnlyViolationK3
  (func $reviewPlanOnlyViolationK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (call $orK3 (call $orK3 (local.get $p0) (local.get $p1)) (local.get $p2))
  )
  (export "reviewPlanOnlyViolationK3" (func $reviewPlanOnlyViolationK3))

  ;; pure flow: reviewAuthorityViolationK3
  (func $reviewAuthorityViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $orK3 (call $notK3 (local.get $p0)) (i32.const -1)))
      )
    )
    (call $orK3 (call $notK3 (local.get $p0)) (i32.const 1))
  )
  (export "reviewAuthorityViolationK3" (func $reviewAuthorityViolationK3))

  ;; pure flow: optionalFieldPresentK3
  (func $optionalFieldPresentK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "optionalFieldPresentK3" (func $optionalFieldPresentK3))

  ;; pure flow: reportFallbackK3
  (func $reportFallbackK3 (param $p0 i32) (result i32)
    (call $optionalFieldPresentK3 (local.get $p0))
  )
  (export "reportFallbackK3" (func $reportFallbackK3))

  ;; pure flow: lowBitModelValidK3
  (func $lowBitModelValidK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "lowBitModelValidK3" (func $lowBitModelValidK3))

  ;; pure flow: severityIsErrorK3
  (func $severityIsErrorK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p0)
  )
  (export "severityIsErrorK3" (func $severityIsErrorK3))

)