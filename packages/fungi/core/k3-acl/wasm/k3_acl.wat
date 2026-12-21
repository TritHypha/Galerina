(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: k3AclDomainOk
  (func $k3AclDomainOk (param $p0 i32) (result i32)
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "k3AclDomainOk" (func $k3AclDomainOk))

  ;; pure flow: k3AclAnd
  (func $k3AclAnd (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3AclDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3AclDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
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
  (export "k3AclAnd" (func $k3AclAnd))

  ;; pure flow: k3AclEvidenceUsable
  (func $k3AclEvidenceUsable (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (call $k3AclDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3AclDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3AclDomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3AclDomainOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "k3AclEvidenceUsable" (func $k3AclEvidenceUsable))

  ;; pure flow: k3AclEvaluate
  (func $k3AclEvaluate (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (i32.ne (call $k3AclDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3AclDomainOk (local.get $p5)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3AclEvidenceUsable (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (call $k3AclAnd (i32.const -1) (local.get $p5)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (call $k3AclAnd (i32.const 0) (local.get $p5)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $k3AclAnd (i32.const 1) (local.get $p5)))
      )
    )
    (i32.const 0)
  )
  (export "k3AclEvaluate" (func $k3AclEvaluate))

)