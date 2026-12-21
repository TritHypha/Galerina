(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: k3DomainOk
  (func $k3DomainOk (param $p0 i32) (result i32)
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
  (export "k3DomainOk" (func $k3DomainOk))

  ;; pure flow: k3Not
  (func $k3Not (param $p0 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "k3Not" (func $k3Not))

  ;; pure flow: k3And
  (func $k3And (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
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
  (export "k3And" (func $k3And))

  ;; pure flow: k3Or
  (func $k3Or (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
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
    (i32.const -1)
  )
  (export "k3Or" (func $k3Or))

  ;; pure flow: k3Implies
  (func $k3Implies (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3Or (call $k3Not (local.get $p0)) (local.get $p1))
  )
  (export "k3Implies" (func $k3Implies))

  ;; pure flow: k3Iff
  (func $k3Iff (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3And (call $k3Implies (local.get $p0) (local.get $p1)) (call $k3Implies (local.get $p1) (local.get $p0)))
  )
  (export "k3Iff" (func $k3Iff))

  ;; pure flow: k3Xor
  (func $k3Xor (param $p0 i32) (param $p1 i32) (result i32)
    (local $either i32)
    (local $both i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $either (call $k3Or (local.get $p0) (local.get $p1)))
    (local.set $both (call $k3And (local.get $p0) (local.get $p1)))
    (call $k3And (local.get $either) (call $k3Not (local.get $both)))
  )
  (export "k3Xor" (func $k3Xor))

  ;; pure flow: k3Any3
  (func $k3Any3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3Or (call $k3Or (local.get $p0) (local.get $p1)) (local.get $p2))
  )
  (export "k3Any3" (func $k3Any3))

  ;; pure flow: k3All3
  (func $k3All3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3And (call $k3And (local.get $p0) (local.get $p1)) (local.get $p2))
  )
  (export "k3All3" (func $k3All3))

  ;; pure flow: k3AnyCount
  (func $k3AnyCount (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (if (i32.ne (local.get $p0) (i32.const 3))
              (then
                (return (i32.const 0))
              )
            )
          )
        )
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $k3Or (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3Or (call $k3Or (local.get $p1) (local.get $p2)) (local.get $p3))
  )
  (export "k3AnyCount" (func $k3AnyCount))

  ;; pure flow: k3AllCount
  (func $k3AllCount (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (if (i32.ne (local.get $p0) (i32.const 3))
              (then
                (return (i32.const 0))
              )
            )
          )
        )
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $k3And (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3And (call $k3And (local.get $p1) (local.get $p2)) (local.get $p3))
  )
  (export "k3AllCount" (func $k3AllCount))

  ;; pure flow: k3ImpliesRequiringEvidence
  (func $k3ImpliesRequiringEvidence (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $lattice i32)
    (if (i32.ne (call $k3DomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3DomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $lattice (call $k3Implies (local.get $p0) (local.get $p1)))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (call $k3And (i32.const 0) (local.get $lattice)))
      )
    )
    (if (i32.eq (local.get $lattice) (i32.const -1))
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
    (local.get $lattice)
  )
  (export "k3ImpliesRequiringEvidence" (func $k3ImpliesRequiringEvidence))

  ;; pure flow: k3UnknownImpliesAllowOrDeny
  (func $k3UnknownImpliesAllowOrDeny (param $p0 i32) (result i32)
    (local $gated i32)
    (local.set $gated (call $k3ImpliesRequiringEvidence (i32.const 0) (i32.const 1) (local.get $p0)))
    (call $k3Or (local.get $gated) (i32.const -1))
  )
  (export "k3UnknownImpliesAllowOrDeny" (func $k3UnknownImpliesAllowOrDeny))

)