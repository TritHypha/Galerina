(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: boolBoundaryAllowedK3
  (func $boolBoundaryAllowedK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "boolBoundaryAllowedK3" (func $boolBoundaryAllowedK3))

  ;; pure flow: boolBoundaryValueK3
  (func $boolBoundaryValueK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "boolBoundaryValueK3" (func $boolBoundaryValueK3))

)