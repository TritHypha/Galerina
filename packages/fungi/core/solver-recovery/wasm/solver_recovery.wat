(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: srAndK3
  (func $srAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "srAndK3" (func $srAndK3))

  ;; pure flow: srEvidenceK3
  (func $srEvidenceK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "srEvidenceK3" (func $srEvidenceK3))

  ;; pure flow: srSolverInputK3
  (func $srSolverInputK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (call $srAndK3 (i32.const 0) (call $srAndK3 (local.get $p1) (local.get $p2))))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $srAndK3 (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $srAndK3 (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const -1)
  )
  (export "srSolverInputK3" (func $srSolverInputK3))

  ;; pure flow: srDiagnosisK3
  (func $srDiagnosisK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $srAndK3 (local.get $p1) (call $srAndK3 (local.get $p2) (local.get $p3))))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (call $srAndK3 (i32.const 0) (call $srAndK3 (local.get $p1) (call $srAndK3 (local.get $p2) (local.get $p3)))))
      )
    )
    (i32.const -1)
  )
  (export "srDiagnosisK3" (func $srDiagnosisK3))

  ;; pure flow: srTimeK3
  (func $srTimeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "srTimeK3" (func $srTimeK3))

  ;; pure flow: srProgressK3
  (func $srProgressK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "srProgressK3" (func $srProgressK3))

  ;; pure flow: srCheckpointK3
  (func $srCheckpointK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    (local $integrity i32)
    (local $solution i32)
    (local.set $integrity (call $srAndK3 (local.get $p2) (call $srAndK3 (local.get $p3) (local.get $p4))))
    (local.set $solution (call $srAndK3 (local.get $p5) (call $srAndK3 (local.get $p6) (call $srAndK3 (local.get $p7) (local.get $p8)))))
    (call $srAndK3 (local.get $p0) (call $srAndK3 (local.get $p1) (call $srAndK3 (local.get $integrity) (local.get $solution))))
  )
  (export "srCheckpointK3" (func $srCheckpointK3))

  ;; pure flow: srStoppedK3
  (func $srStoppedK3 (param $p0 i32) (result i32)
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
    (return (i32.const -1))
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
  (export "srStoppedK3" (func $srStoppedK3))

  ;; pure flow: srRecoverK3
  (func $srRecoverK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (call $srAndK3 (local.get $p0) (call $srAndK3 (call $srStoppedK3 (local.get $p1)) (call $srAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "srRecoverK3" (func $srRecoverK3))

  ;; pure flow: srExitK3
  (func $srExitK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "srExitK3" (func $srExitK3))

)