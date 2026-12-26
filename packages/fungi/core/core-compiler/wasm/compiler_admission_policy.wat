(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: caEvidenceK3
  (func $caEvidenceK3 (param $p0 i32) (result i32)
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
  (export "caEvidenceK3" (func $caEvidenceK3))

  ;; pure flow: caAndK3
  (func $caAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $x i32)
    (local $y i32)
    (local.set $x (call $caEvidenceK3 (local.get $p0)))
    (local.set $y (call $caEvidenceK3 (local.get $p1)))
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
  (export "caAndK3" (func $caAndK3))

  ;; pure flow: caActionK3
  (func $caActionK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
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
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "caActionK3" (func $caActionK3))

  ;; pure flow: caImportsK3
  (func $caImportsK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "caImportsK3" (func $caImportsK3))

  ;; pure flow: caCompilerK3
  (func $caCompilerK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local.set $a (call $caAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $caAndK3 (local.get $p2) (local.get $p3)))
    (local.set $c (call $caAndK3 (call $caImportsK3 (local.get $p4)) (local.get $p5)))
    (call $caAndK3 (call $caAndK3 (local.get $a) (local.get $b)) (local.get $c))
  )
  (export "caCompilerK3" (func $caCompilerK3))

  ;; pure flow: caAdmissionK3
  (func $caAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    (local $gates i32)
    (local $binding i32)
    (local $authority i32)
    (local $request i32)
    (local.set $gates (call $caAndK3 (local.get $p0) (call $caAndK3 (local.get $p1) (local.get $p2))))
    (local.set $binding (call $caAndK3 (local.get $p4) (local.get $p5)))
    (local.set $authority (call $caAndK3 (local.get $p3) (local.get $p6)))
    (local.set $request (call $caAndK3 (local.get $p7) (call $caActionK3 (local.get $p8))))
    (call $caAndK3 (call $caAndK3 (local.get $gates) (local.get $binding)) (call $caAndK3 (local.get $authority) (local.get $request)))
  )
  (export "caAdmissionK3" (func $caAdmissionK3))

)