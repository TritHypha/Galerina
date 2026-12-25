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

  ;; pure flow: triRegexBudgetAdmissionK3
  (func $triRegexBudgetAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (i32.const 1)
  )
  (export "triRegexBudgetAdmissionK3" (func $triRegexBudgetAdmissionK3))

  ;; pure flow: hostNestingCeiling
  (func $hostNestingCeiling (result i32)
    (i32.const 32)
  )
  (export "hostNestingCeiling" (func $hostNestingCeiling))

  ;; pure flow: defaultMaxInstructions
  (func $defaultMaxInstructions (result i32)
    (i32.const 4096)
  )
  (export "defaultMaxInstructions" (func $defaultMaxInstructions))

  ;; pure flow: defaultMaxPatternLength
  (func $defaultMaxPatternLength (result i32)
    (i32.const 4096)
  )
  (export "defaultMaxPatternLength" (func $defaultMaxPatternLength))

  ;; pure flow: defaultMaxRepetition
  (func $defaultMaxRepetition (result i32)
    (i32.const 1000)
  )
  (export "defaultMaxRepetition" (func $defaultMaxRepetition))

  ;; pure flow: defaultFindAllMaxMatches
  (func $defaultFindAllMaxMatches (result i32)
    (i32.const 128)
  )
  (export "defaultFindAllMaxMatches" (func $defaultFindAllMaxMatches))

  ;; pure flow: defaultFindAllMaxSubjectCodePoints
  (func $defaultFindAllMaxSubjectCodePoints (result i32)
    (i32.const 4096)
  )
  (export "defaultFindAllMaxSubjectCodePoints" (func $defaultFindAllMaxSubjectCodePoints))

  ;; pure flow: defaultFindAllMaxWorkUnits
  (func $defaultFindAllMaxWorkUnits (result i32)
    (i32.const 1000000)
  )
  (export "defaultFindAllMaxWorkUnits" (func $defaultFindAllMaxWorkUnits))

  ;; pure flow: validateBudgetFieldK3
  (func $validateBudgetFieldK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateBudgetFieldK3" (func $validateBudgetFieldK3))

  ;; pure flow: validateMaxNestingCeilingK3
  (func $validateMaxNestingCeilingK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateMaxNestingCeilingK3" (func $validateMaxNestingCeilingK3))

  ;; pure flow: validatePatternLengthK3
  (func $validatePatternLengthK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validatePatternLengthK3" (func $validatePatternLengthK3))

  ;; pure flow: validateInstructionCountK3
  (func $validateInstructionCountK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateInstructionCountK3" (func $validateInstructionCountK3))

  ;; pure flow: isRepetitionOrderValidK3
  (func $isRepetitionOrderValidK3 (param $p0 i64) (param $p1 i32) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isRepetitionOrderValidK3" (func $isRepetitionOrderValidK3))

  ;; pure flow: isRepetitionWithinCapK3
  (func $isRepetitionWithinCapK3 (param $p0 i64) (param $p1 i32) (param $p2 i64) (param $p3 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p3) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isRepetitionWithinCapK3" (func $isRepetitionWithinCapK3))

  ;; pure flow: validateNestingPushK3
  (func $validateNestingPushK3 (param $p0 i64) (param $p1 i64) (result i32)
    (local $nextNest i64)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $nextNest (call $fungi_checked_add_i64 (local.get $p0) (i64.const 1)))
    (if (i64.gt_s (local.get $nextNest) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateNestingPushK3" (func $validateNestingPushK3))

  ;; pure flow: validateFindAllOptionK3
  (func $validateFindAllOptionK3 (param $p0 i32) (param $p1 i64) (result i32)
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
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateFindAllOptionK3" (func $validateFindAllOptionK3))

  ;; pure flow: validateFindAllSubjectK3
  (func $validateFindAllSubjectK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateFindAllSubjectK3" (func $validateFindAllSubjectK3))

  ;; pure flow: validateFindAllMatchCountK3
  (func $validateFindAllMatchCountK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateFindAllMatchCountK3" (func $validateFindAllMatchCountK3))

  ;; pure flow: validateFindAllRuntimeWorkK3
  (func $validateFindAllRuntimeWorkK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.le_s (local.get $p2) (i64.const 0))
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
    (if (i64.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateFindAllRuntimeWorkK3" (func $validateFindAllRuntimeWorkK3))

  ;; pure flow: validateFindAllSpanK3
  (func $validateFindAllSpanK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (param $p4 i64) (result i32)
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
    (if (i64.lt_s (local.get $p4) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateFindAllSpanK3" (func $validateFindAllSpanK3))

  ;; pure flow: shouldContinueFindAllLoopK3
  (func $shouldContinueFindAllLoopK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i64.eq (local.get $p1) (i64.const 0)) (then (i64.eq (local.get $p0) (i64.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "shouldContinueFindAllLoopK3" (func $shouldContinueFindAllLoopK3))

  ;; pure flow: nextFindAllCursor
  (func $nextFindAllCursor (param $p0 i64) (param $p1 i64) (result i64)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.gt_s (local.get $p1) (i64.const 1))
      (then
        (return (call $fungi_checked_add_i64 (local.get $p0) (local.get $p1)))
      )
    )
    (call $fungi_checked_add_i64 (local.get $p0) (i64.const 1))
  )
  (export "nextFindAllCursor" (func $nextFindAllCursor))

)