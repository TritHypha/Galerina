(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: scEvidenceK3
  (func $scEvidenceK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "scEvidenceK3" (func $scEvidenceK3))

  ;; pure flow: scAndK3
  (func $scAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $x i32)
    (local $y i32)
    (local.set $x (call $scEvidenceK3 (local.get $p0)))
    (local.set $y (call $scEvidenceK3 (local.get $p1)))
    (if (i32.eq (local.get $x) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $y) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $x) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $y) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "scAndK3" (func $scAndK3))

  ;; pure flow: scEncodingK3
  (func $scEncodingK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $scAndK3 (local.get $p0) (local.get $p1))
  )
  (export "scEncodingK3" (func $scEncodingK3))

  ;; pure flow: scBudgetK3
  (func $scBudgetK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 112))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p1) (i32.const 4096))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p2) (i32.const 4))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p3) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p3) (i32.const 12))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p4) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p4) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "scBudgetK3" (func $scBudgetK3))

  ;; pure flow: scInt32K3
  (func $scInt32K3 (param $p0 i32) (result i32)
    (call $scEvidenceK3 (local.get $p0))
  )
  (export "scInt32K3" (func $scInt32K3))

  ;; pure flow: scSlotK3
  (func $scSlotK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $e i32)
    (local.set $e (call $scEvidenceK3 (local.get $p0)))
    (if (i32.ne (local.get $e) (i32.const 1))
      (then
        (return (local.get $e))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p3) (local.get $p4))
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
    (i32.const -1)
  )
  (export "scSlotK3" (func $scSlotK3))

  ;; pure flow: scAdmissionK3
  (func $scAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $boundary i32)
    (local $binding i32)
    (local $permission i32)
    (local.set $boundary (call $scAndK3 (local.get $p0) (call $scEncodingK3 (local.get $p1) (local.get $p2))))
    (local.set $binding (call $scAndK3 (call $scAndK3 (local.get $p3) (local.get $p4)) (local.get $p5)))
    (local.set $permission (call $scAndK3 (local.get $p6) (local.get $p7)))
    (call $scAndK3 (call $scAndK3 (local.get $boundary) (local.get $binding)) (local.get $permission))
  )
  (export "scAdmissionK3" (func $scAdmissionK3))

  ;; pure flow: scResultK3
  (func $scResultK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (call $scAndK3 (call $scAndK3 (local.get $p0) (local.get $p1)) (call $scAndK3 (local.get $p2) (local.get $p3)))
  )
  (export "scResultK3" (func $scResultK3))

)