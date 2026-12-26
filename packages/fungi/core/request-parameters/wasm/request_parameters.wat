(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: rpStep
  (func $rpStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 3))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (local.get $p1) (i32.const 4))
          (then
            (return (i32.const 5))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 5))
          (then
            (if (i32.lt_s (local.get $p2) (i32.const 8))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 6))
          (then
            (if (i32.gt_s (local.get $p2) (i32.const 0))
              (then
                (return (i32.const 7))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 7))
          (then
            (if (i32.gt_s (local.get $p2) (i32.const 0))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (if (i32.eq (local.get $p1) (i32.const 6))
          (then
            (if (i32.gt_s (local.get $p2) (i32.const 0))
              (then
                (return (i32.const 7))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 7))
          (then
            (if (i32.gt_s (local.get $p2) (i32.const 0))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "rpStep" (func $rpStep))

  ;; pure flow: rpCharK3
  (func $rpCharK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 57))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 90))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 122))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpCharK3" (func $rpCharK3))

  ;; pure flow: rpFinishK3
  (func $rpFinishK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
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
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpFinishK3" (func $rpFinishK3))

  ;; pure flow: rpRestriction
  (func $rpRestriction (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 2))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "rpRestriction" (func $rpRestriction))

  ;; pure flow: rpExitK3
  (func $rpExitK3 (param $p0 i32) (result i32)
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
  (export "rpExitK3" (func $rpExitK3))

)