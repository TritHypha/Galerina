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

  ;; pure flow: holdRefusalCode
  (func $holdRefusalCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "holdRefusalCode" (func $holdRefusalCode))

  ;; pure flow: holdRequestAdmissionK3
  (func $holdRequestAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $holdRefusalCode (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "holdRequestAdmissionK3" (func $holdRequestAdmissionK3))

  ;; pure flow: holdForbiddenActVerdictK3
  (func $holdForbiddenActVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "holdForbiddenActVerdictK3" (func $holdForbiddenActVerdictK3))

  ;; pure flow: isBcryptLengthWithinLimitK3
  (func $isBcryptLengthWithinLimitK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 72))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isBcryptLengthWithinLimitK3" (func $isBcryptLengthWithinLimitK3))

  ;; pure flow: cryptoProviderPreCheckCode
  (func $cryptoProviderPreCheckCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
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
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p3) (i32.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p4) (i32.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p5) (i32.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "cryptoProviderPreCheckCode" (func $cryptoProviderPreCheckCode))

  ;; pure flow: cryptoProviderResultVerdictK3
  (func $cryptoProviderResultVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p6)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p7)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p8)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p9)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (if (i32.eq (local.get $p6) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p7) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (if (i32.ne (local.get $p3) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p4) (local.get $p0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p8) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p9) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "cryptoProviderResultVerdictK3" (func $cryptoProviderResultVerdictK3))

)