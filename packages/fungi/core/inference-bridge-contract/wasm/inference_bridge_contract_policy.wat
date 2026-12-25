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

  ;; pure flow: determinismViolationK3
  (func $determinismViolationK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $andK3 (local.get $p0) (call $notK3 (call $conditionVerdictK3 (local.get $p1))))
  )
  (export "determinismViolationK3" (func $determinismViolationK3))

  ;; pure flow: appendOldExtensionTierK3
  (func $appendOldExtensionTierK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (call $orK3 (call $orK3 (call $conditionVerdictK3 (local.get $p0)) (call $conditionVerdictK3 (local.get $p1))) (call $conditionVerdictK3 (local.get $p2)))
  )
  (export "appendOldExtensionTierK3" (func $appendOldExtensionTierK3))

  ;; pure flow: appendMeasuredExtensionTierK3
  (func $appendMeasuredExtensionTierK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $orK3 (call $conditionVerdictK3 (local.get $p0)) (call $conditionVerdictK3 (local.get $p1)))
  )
  (export "appendMeasuredExtensionTierK3" (func $appendMeasuredExtensionTierK3))

  ;; pure flow: appendDeclaredExtensionTierK3
  (func $appendDeclaredExtensionTierK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "appendDeclaredExtensionTierK3" (func $appendDeclaredExtensionTierK3))

  ;; pure flow: witnessTruthyK3
  (func $witnessTruthyK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "witnessTruthyK3" (func $witnessTruthyK3))

  ;; pure flow: canonNumClass
  (func $canonNumClass (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 4)
  )
  (export "canonNumClass" (func $canonNumClass))

  ;; pure flow: requiredFieldMissingK3
  (func $requiredFieldMissingK3 (param $p0 i32) (result i32)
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
  (export "requiredFieldMissingK3" (func $requiredFieldMissingK3))

  ;; pure flow: requiredDigestInvalidK3
  (func $requiredDigestInvalidK3 (param $p0 i32) (result i32)
    (call $notK3 (local.get $p0))
  )
  (export "requiredDigestInvalidK3" (func $requiredDigestInvalidK3))

  ;; pure flow: optionalDigestInvalidK3
  (func $optionalDigestInvalidK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (call $notK3 (local.get $p1))
  )
  (export "optionalDigestInvalidK3" (func $optionalDigestInvalidK3))

  ;; pure flow: certifiedUnverifiedK3
  (func $certifiedUnverifiedK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $andK3 (local.get $p0) (local.get $p1))
  )
  (export "certifiedUnverifiedK3" (func $certifiedUnverifiedK3))

  ;; pure flow: definedNonFiniteK3
  (func $definedNonFiniteK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "definedNonFiniteK3" (func $definedNonFiniteK3))

  ;; pure flow: toleranceModeK3
  (func $toleranceModeK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p0)
  )
  (export "toleranceModeK3" (func $toleranceModeK3))

  ;; pure flow: toleranceNotPositiveFiniteK3
  (func $toleranceNotPositiveFiniteK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "toleranceNotPositiveFiniteK3" (func $toleranceNotPositiveFiniteK3))

  ;; pure flow: minFidelityDeclaredK3
  (func $minFidelityDeclaredK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "minFidelityDeclaredK3" (func $minFidelityDeclaredK3))

  ;; pure flow: optionalUnitIntervalInvalidK3
  (func $optionalUnitIntervalInvalidK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "optionalUnitIntervalInvalidK3" (func $optionalUnitIntervalInvalidK3))

  ;; pure flow: floorUnprovenK3
  (func $floorUnprovenK3 (param $p0 i32) (result i32)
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
  (export "floorUnprovenK3" (func $floorUnprovenK3))

  ;; pure flow: belowFloorK3
  (func $belowFloorK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "belowFloorK3" (func $belowFloorK3))

  ;; pure flow: witnessPresentK3
  (func $witnessPresentK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "witnessPresentK3" (func $witnessPresentK3))

  ;; pure flow: witnessBoundInvalidK3
  (func $witnessBoundInvalidK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "witnessBoundInvalidK3" (func $witnessBoundInvalidK3))

  ;; pure flow: declaredTighterThanWitnessK3
  (func $declaredTighterThanWitnessK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p2))
  )
  (export "declaredTighterThanWitnessK3" (func $declaredTighterThanWitnessK3))

)