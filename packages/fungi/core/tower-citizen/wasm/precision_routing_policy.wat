(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: opSensitivityMilli
  (func $opSensitivityMilli (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 200))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 600))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 300))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 900))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 800))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 400))
      )
    )
    (i32.const -1)
  )
  (export "opSensitivityMilli" (func $opSensitivityMilli))

  ;; pure flow: routePrecisionBaseCode
  (func $routePrecisionBaseCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $sens i32)
    (local.set $sens (call $opSensitivityMilli (local.get $p0)))
    (if (i32.lt_s (local.get $sens) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.ge_s (local.get $sens) (i32.const 850))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $sens) (i32.const 700))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $sens) (i32.const 700))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (i32.const 6))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.lt_s (local.get $sens) (i32.const 500))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.lt_s (local.get $sens) (i32.const 400))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 3)
  )
  (export "routePrecisionBaseCode" (func $routePrecisionBaseCode))

  ;; pure flow: routePrecisionCode
  (func $routePrecisionCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $sens i32)
    (local $base i32)
    (local.set $sens (call $opSensitivityMilli (local.get $p0)))
    (if (i32.lt_s (local.get $sens) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (local.set $base (call $routePrecisionBaseCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $sens) (i32.const 700))
          (then
            (if (i32.eq (local.get $base) (i32.const 3))
              (then
                (return (i32.const 1))
              )
            )
            (return (local.get $base))
          )
        )
        (return (local.get $base))
      )
    )
    (local.get $base)
  )
  (export "routePrecisionCode" (func $routePrecisionCode))

  ;; pure flow: routePrecisionBranchCode
  (func $routePrecisionBranchCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $sens i32)
    (local $base i32)
    (local.set $sens (call $opSensitivityMilli (local.get $p0)))
    (if (i32.lt_s (local.get $sens) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $sens) (i32.const 850))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $base (call $routePrecisionBaseCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $sens) (i32.const 700))
          (then
            (if (i32.eq (local.get $base) (i32.const 3))
              (then
                (return (i32.const 8))
              )
            )
            (return (call $routePrecisionBaseBranchCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
          )
        )
        (return (call $routePrecisionBaseBranchCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
      )
    )
    (call $routePrecisionBaseBranchCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3))
  )
  (export "routePrecisionBranchCode" (func $routePrecisionBranchCode))

  ;; pure flow: routePrecisionBaseBranchCode
  (func $routePrecisionBaseBranchCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $sens i32)
    (local.set $sens (call $opSensitivityMilli (local.get $p0)))
    (if (i32.lt_s (local.get $sens) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $sens) (i32.const 850))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $sens) (i32.const 700))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $sens) (i32.const 700))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (i32.const 6))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.lt_s (local.get $sens) (i32.const 500))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 7))
      )
    )
    (if (i32.lt_s (local.get $sens) (i32.const 400))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 7)
  )
  (export "routePrecisionBaseBranchCode" (func $routePrecisionBaseBranchCode))

  ;; pure flow: schedulingStaticK3
  (func $schedulingStaticK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "schedulingStaticK3" (func $schedulingStaticK3))

)