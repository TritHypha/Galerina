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

  ;; pure flow: notPositiveViolationK3
  (func $notPositiveViolationK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.le_s (local.get $p1) (i64.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p2))
  )
  (export "notPositiveViolationK3" (func $notPositiveViolationK3))

  ;; pure flow: greaterThanViolationK3
  (func $greaterThanViolationK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.gt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p3))
  )
  (export "greaterThanViolationK3" (func $greaterThanViolationK3))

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

  ;; pure flow: reviewLimitInvalidK3
  (func $reviewLimitInvalidK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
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
        (return (i32.const 1))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "reviewLimitInvalidK3" (func $reviewLimitInvalidK3))

  ;; pure flow: lowbitReviewMaxOutputTokens
  (func $lowbitReviewMaxOutputTokens (result i32)
    (i32.const 4096)
  )
  (export "lowbitReviewMaxOutputTokens" (func $lowbitReviewMaxOutputTokens))

  ;; pure flow: lowbitReviewMaxTimeoutMs
  (func $lowbitReviewMaxTimeoutMs (result i32)
    (i32.const 120000)
  )
  (export "lowbitReviewMaxTimeoutMs" (func $lowbitReviewMaxTimeoutMs))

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

)