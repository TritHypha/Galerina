(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: isOmniStateValidK3
  (func $isOmniStateValidK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isOmniStateValidK3" (func $isOmniStateValidK3))

  ;; pure flow: isOmniUncertainK3
  (func $isOmniUncertainK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 3)) (then (i32.le_s (local.get $p0) (i32.const 8))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isOmniUncertainK3" (func $isOmniUncertainK3))

  ;; pure flow: omniToDecisionCode
  (func $omniToDecisionCode (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isOmniStateValidK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.gt_s (local.get $p1) (i32.const 10000))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ge_s (local.get $p1) (i32.const 8000))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
    )
    (i32.const 2)
  )
  (export "omniToDecisionCode" (func $omniToDecisionCode))

  ;; pure flow: omniTraceRuleCode
  (func $omniTraceRuleCode (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isOmniStateValidK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 10000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $p1) (i32.const 8000))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 3))
      )
    )
    (i32.const 4)
  )
  (export "omniTraceRuleCode" (func $omniTraceRuleCode))

  ;; pure flow: omniEvidenceCountVerdictK3
  (func $omniEvidenceCountVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "omniEvidenceCountVerdictK3" (func $omniEvidenceCountVerdictK3))

  ;; pure flow: holdPinRequestVerdict
  (func $holdPinRequestVerdict (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -2)
  )
  (export "holdPinRequestVerdict" (func $holdPinRequestVerdict))

)