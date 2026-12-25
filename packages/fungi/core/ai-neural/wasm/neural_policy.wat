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

  ;; pure flow: neuralInferenceAdmissionK3
  (func $neuralInferenceAdmissionK3 (param $p0 i32) (result i32)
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
  (export "neuralInferenceAdmissionK3" (func $neuralInferenceAdmissionK3))

  ;; pure flow: neuralArtifactVerificationK3
  (func $neuralArtifactVerificationK3 (param $p0 i32) (result i32)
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
  (export "neuralArtifactVerificationK3" (func $neuralArtifactVerificationK3))

  ;; pure flow: requiredTextMissingK3
  (func $requiredTextMissingK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p1)
  )
  (export "requiredTextMissingK3" (func $requiredTextMissingK3))

  ;; pure flow: patternInvalidK3
  (func $patternInvalidK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (call $notK3 (local.get $p1))
  )
  (export "patternInvalidK3" (func $patternInvalidK3))

  ;; pure flow: vocabularyUnknownK3
  (func $vocabularyUnknownK3 (param $p0 i32) (result i32)
    (call $notK3 (local.get $p0))
  )
  (export "vocabularyUnknownK3" (func $vocabularyUnknownK3))

  ;; pure flow: notBooleanViolationK3
  (func $notBooleanViolationK3 (param $p0 i32) (result i32)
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
  (export "notBooleanViolationK3" (func $notBooleanViolationK3))

  ;; pure flow: notStrictFalseK3
  (func $notStrictFalseK3 (param $p0 i32) (result i32)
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
  (export "notStrictFalseK3" (func $notStrictFalseK3))

  ;; pure flow: literalMismatchK3
  (func $literalMismatchK3 (param $p0 i32) (result i32)
    (call $notK3 (local.get $p0))
  )
  (export "literalMismatchK3" (func $literalMismatchK3))

  ;; pure flow: unitIntervalK3
  (func $unitIntervalK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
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
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "unitIntervalK3" (func $unitIntervalK3))

  ;; pure flow: unitIntervalInvalidK3
  (func $unitIntervalInvalidK3 (param $p0 i32) (result i32)
    (call $notK3 (local.get $p0))
  )
  (export "unitIntervalInvalidK3" (func $unitIntervalInvalidK3))

  ;; pure flow: shapeEqualStepK3
  (func $shapeEqualStepK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $andK3 (local.get $p0) (local.get $p1))
  )
  (export "shapeEqualStepK3" (func $shapeEqualStepK3))

  ;; pure flow: shapeMismatchK3
  (func $shapeMismatchK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $orK3 (local.get $p0) (call $notK3 (local.get $p1)))
  )
  (export "shapeMismatchK3" (func $shapeMismatchK3))

  ;; pure flow: confidenceDiagnosticCode
  (func $confidenceDiagnosticCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.eq (call $isK3Verdict (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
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
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const -1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "confidenceDiagnosticCode" (func $confidenceDiagnosticCode))

  ;; pure flow: personalDataBasisDiagnosticCode
  (func $personalDataBasisDiagnosticCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (call $isK3Verdict (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "personalDataBasisDiagnosticCode" (func $personalDataBasisDiagnosticCode))

  ;; pure flow: duplicateIdK3
  (func $duplicateIdK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "duplicateIdK3" (func $duplicateIdK3))

  ;; pure flow: planUnregisteredK3
  (func $planUnregisteredK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "planUnregisteredK3" (func $planUnregisteredK3))

  ;; pure flow: planDatasetMismatchK3
  (func $planDatasetMismatchK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p0)
  )
  (export "planDatasetMismatchK3" (func $planDatasetMismatchK3))

  ;; pure flow: artifactFormatDiagnosticCode
  (func $artifactFormatDiagnosticCode (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "artifactFormatDiagnosticCode" (func $artifactFormatDiagnosticCode))

  ;; pure flow: observedDigestMismatchK3
  (func $observedDigestMismatchK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (call $notK3 (local.get $p2))
  )
  (export "observedDigestMismatchK3" (func $observedDigestMismatchK3))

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

  ;; pure flow: severityEqualsK3
  (func $severityEqualsK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p0)
  )
  (export "severityEqualsK3" (func $severityEqualsK3))

)