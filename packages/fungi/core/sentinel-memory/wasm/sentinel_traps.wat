(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: trapVerdictK3
  (func $trapVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 15))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "trapVerdictK3" (func $trapVerdictK3))

  ;; pure flow: trapFamily
  (func $trapFamily (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 15))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "trapFamily" (func $trapFamily))

)