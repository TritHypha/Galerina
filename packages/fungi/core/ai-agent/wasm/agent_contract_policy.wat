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

  ;; pure flow: blankViolationK3
  (func $blankViolationK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "blankViolationK3" (func $blankViolationK3))

  ;; pure flow: notGreaterThanZeroViolationK3
  (func $notGreaterThanZeroViolationK3 (param $p0 i32) (result i32)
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
  (export "notGreaterThanZeroViolationK3" (func $notGreaterThanZeroViolationK3))

  ;; pure flow: flagViolationK3
  (func $flagViolationK3 (param $p0 i32) (result i32)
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
  (export "flagViolationK3" (func $flagViolationK3))

  ;; pure flow: optionalPositiveViolationK3
  (func $optionalPositiveViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (call $notGreaterThanZeroViolationK3 (local.get $p1))
  )
  (export "optionalPositiveViolationK3" (func $optionalPositiveViolationK3))

  ;; pure flow: toolConflictViolationK3
  (func $toolConflictViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (call $flagViolationK3 (local.get $p1))
  )
  (export "toolConflictViolationK3" (func $toolConflictViolationK3))

  ;; pure flow: zeroLengthViolationK3
  (func $zeroLengthViolationK3 (param $p0 i32) (result i32)
    (call $flagViolationK3 (local.get $p0))
  )
  (export "zeroLengthViolationK3" (func $zeroLengthViolationK3))

  ;; pure flow: mergeFindingAction
  (func $mergeFindingAction (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $mergeEvidenceBranch (local.get $p1) (local.get $p2) (local.get $p3)))
      )
    )
    (call $mergeConfidenceBranch (local.get $p2) (local.get $p3))
  )
  (export "mergeFindingAction" (func $mergeFindingAction))

  ;; pure flow: mergeEvidenceBranch
  (func $mergeEvidenceBranch (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (call $mergeConfidenceBranch (local.get $p1) (local.get $p2))
  )
  (export "mergeEvidenceBranch" (func $mergeEvidenceBranch))

  ;; pure flow: mergeConfidenceBranch
  (func $mergeConfidenceBranch (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 4)
  )
  (export "mergeConfidenceBranch" (func $mergeConfidenceBranch))

  ;; pure flow: evidenceMissingK3
  (func $evidenceMissingK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (call $blankViolationK3 (local.get $p1))
  )
  (export "evidenceMissingK3" (func $evidenceMissingK3))

  ;; pure flow: highImpactSeverityK3
  (func $highImpactSeverityK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "highImpactSeverityK3" (func $highImpactSeverityK3))

  ;; pure flow: humanReviewRequiredK3
  (func $humanReviewRequiredK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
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
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "humanReviewRequiredK3" (func $humanReviewRequiredK3))

  ;; pure flow: runNotPassedK3
  (func $runNotPassedK3 (param $p0 i32) (result i32)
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
  (export "runNotPassedK3" (func $runNotPassedK3))

)