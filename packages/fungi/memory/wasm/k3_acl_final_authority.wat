(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: k3FinalAclDenial
  (func $k3FinalAclDenial (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (call $k3FinalAbsentDenial (local.get $p3)))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const -1))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "k3FinalAclDenial" (func $k3FinalAclDenial))

  ;; pure flow: k3FinalAbsentDenial
  (func $k3FinalAbsentDenial (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "k3FinalAbsentDenial" (func $k3FinalAbsentDenial))

  ;; pure flow: k3FinalAuthorityReason
  (func $k3FinalAuthorityReason (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    (local $denial i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p8) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $denial (call $k3FinalAclDenial (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)))
    (if (i32.ne (local.get $denial) (i32.const 0))
      (then
        (return (local.get $denial))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const -1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p7) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.ne (local.get $p8) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (i32.const 1)
  )
  (export "k3FinalAuthorityReason" (func $k3FinalAuthorityReason))

  ;; pure flow: k3FinalAuthorityVerdict
  (func $k3FinalAuthorityVerdict (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const -1))
      )
      (else
    (return (i32.const 0))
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
  (export "k3FinalAuthorityVerdict" (func $k3FinalAuthorityVerdict))

)