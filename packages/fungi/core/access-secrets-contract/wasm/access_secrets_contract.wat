(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: asDirectiveK3
  (func $asDirectiveK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.le_s (local.get $p1) (i32.const 5))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 6))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.le_s (local.get $p1) (i32.const 8))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 9))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.le_s (local.get $p1) (i32.const 13))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 14))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.le_s (local.get $p1) (i32.const 17))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "asDirectiveK3" (func $asDirectiveK3))

  ;; pure flow: asFinishK3
  (func $asFinishK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "asFinishK3" (func $asFinishK3))

  ;; pure flow: asExitK3
  (func $asExitK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "asExitK3" (func $asExitK3))

)