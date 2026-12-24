(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: segmentAccessK3
  (func $segmentAccessK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "segmentAccessK3" (func $segmentAccessK3))

  ;; pure flow: segmentAccessTrap
  (func $segmentAccessTrap (param $p0 i32) (param $p1 i32) (result i32)
    (local $v i32)
    (local.set $v (call $segmentAccessK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $v) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 9)
  )
  (export "segmentAccessTrap" (func $segmentAccessTrap))

)