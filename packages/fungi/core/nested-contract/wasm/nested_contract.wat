(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: ncContextK3
  (func $ncContextK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ncContextK3" (func $ncContextK3))

  ;; pure flow: ncTokenK3
  (func $ncTokenK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 6))
          (then
            (if (i32.eq (local.get $p2) (i32.const 0))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (if (i32.eq (local.get $p1) (i32.const 1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.le_s (local.get $p1) (i32.const 9))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "ncTokenK3" (func $ncTokenK3))

  ;; pure flow: ncFinishK3
  (func $ncFinishK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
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
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "ncFinishK3" (func $ncFinishK3))

  ;; pure flow: ncExitK3
  (func $ncExitK3 (param $p0 i32) (result i32)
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
  (export "ncExitK3" (func $ncExitK3))

)