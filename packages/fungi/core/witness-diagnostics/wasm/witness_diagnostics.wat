(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: wdAndK3
  (func $wdAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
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
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wdAndK3" (func $wdAndK3))

  ;; pure flow: wdCountK3
  (func $wdCountK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wdCountK3" (func $wdCountK3))

  ;; pure flow: wdLetterK3
  (func $wdLetterK3 (param $p0 i32) (result i32)
    (if (i32.ge_s (local.get $p0) (i32.const 65))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 90))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.ge_s (local.get $p0) (i32.const 97))
          (then
            (if (i32.le_s (local.get $p0) (i32.const 122))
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
  (export "wdLetterK3" (func $wdLetterK3))

  ;; pure flow: wdCharK3
  (func $wdCharK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 31))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $wdLetterK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdCharK3" (func $wdCharK3))

  ;; pure flow: wdPrefixLengthK3
  (func $wdPrefixLengthK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdPrefixLengthK3" (func $wdPrefixLengthK3))

  ;; pure flow: wdPrefixCharK3
  (func $wdPrefixCharK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $wdCharK3 (local.get $p0) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $wdCharK3 (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdPrefixCharK3" (func $wdPrefixCharK3))

  ;; pure flow: wdDependencyK3
  (func $wdDependencyK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wdDependencyK3" (func $wdDependencyK3))

  ;; pure flow: wdScopeK3
  (func $wdScopeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p0) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (if (i32.ne (local.get $p1) (i32.const -1))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.eq (local.get $p2) (i32.const 2))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (if (i32.ne (local.get $p1) (i32.const -1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdScopeK3" (func $wdScopeK3))

  ;; pure flow: wdClosureK3
  (func $wdClosureK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (if (i32.ne (local.get $p1) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdClosureK3" (func $wdClosureK3))

  ;; pure flow: wdIntervalK3
  (func $wdIntervalK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdIntervalK3" (func $wdIntervalK3))

  ;; pure flow: wdRangeK3
  (func $wdRangeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wdRangeK3" (func $wdRangeK3))

  ;; pure flow: wdBoundsK3
  (func $wdBoundsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wdBoundsK3" (func $wdBoundsK3))

  ;; pure flow: wdObligationK3
  (func $wdObligationK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $wdRangeK3 (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $wdRangeK3 (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $wdBoundsK3 (local.get $p1) (local.get $p2) (local.get $p3)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wdObligationK3" (func $wdObligationK3))

  ;; pure flow: wdClaimK3
  (func $wdClaimK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdClaimK3" (func $wdClaimK3))

  ;; pure flow: wdLowerFactK3
  (func $wdLowerFactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.lt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wdLowerFactK3" (func $wdLowerFactK3))

  ;; pure flow: wdUpperFactK3
  (func $wdUpperFactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wdUpperFactK3" (func $wdUpperFactK3))

  ;; pure flow: wdEvidenceFactK3
  (func $wdEvidenceFactK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdEvidenceFactK3" (func $wdEvidenceFactK3))

  ;; pure flow: wdNonemptyK3
  (func $wdNonemptyK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wdNonemptyK3" (func $wdNonemptyK3))

  ;; pure flow: wdCoverageK3
  (func $wdCoverageK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wdCoverageK3" (func $wdCoverageK3))

  ;; pure flow: wdAdmitK3
  (func $wdAdmitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (call $wdAndK3 (local.get $p0) (call $wdAndK3 (local.get $p1) (call $wdAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "wdAdmitK3" (func $wdAdmitK3))

  ;; pure flow: wdExitK3
  (func $wdExitK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wdExitK3" (func $wdExitK3))

)