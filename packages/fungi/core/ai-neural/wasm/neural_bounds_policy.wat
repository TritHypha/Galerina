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

  ;; pure flow: zeroLengthViolationK3
  (func $zeroLengthViolationK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.eq (local.get $p1) (i64.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p2))
  )
  (export "zeroLengthViolationK3" (func $zeroLengthViolationK3))

  ;; pure flow: trimmedBlankK3
  (func $trimmedBlankK3 (param $p0 i32) (param $p1 i64) (result i32)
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
    (if (i64.eq (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "trimmedBlankK3" (func $trimmedBlankK3))

  ;; pure flow: positiveSafeIntegerViolationK3
  (func $positiveSafeIntegerViolationK3 (param $p0 i32) (param $p1 i64) (result i32)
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
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "positiveSafeIntegerViolationK3" (func $positiveSafeIntegerViolationK3))

  ;; pure flow: artifactTooLargeK3
  (func $artifactTooLargeK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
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
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "artifactTooLargeK3" (func $artifactTooLargeK3))

  ;; pure flow: strictUnequalK3
  (func $strictUnequalK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.ne (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p3))
  )
  (export "strictUnequalK3" (func $strictUnequalK3))

  ;; pure flow: strictEqualK3
  (func $strictEqualK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.eq (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p3))
  )
  (export "strictEqualK3" (func $strictEqualK3))

)