(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: incExitK3
  (func $incExitK3 (param $p0 i32) (result i32)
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
  (export "incExitK3" (func $incExitK3))

  ;; pure flow: incAndK3
  (func $incAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "incAndK3" (func $incAndK3))

  ;; pure flow: incTargetKindK3
  (func $incTargetKindK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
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
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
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
  (export "incTargetKindK3" (func $incTargetKindK3))

  ;; pure flow: incKeyCanonicalK3
  (func $incKeyCanonicalK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $targetK3 i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $ab i32)
    (local.set $targetK3 (call $incTargetKindK3 (local.get $p5)))
    (local.set $a (call $incAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $incAndK3 (local.get $p2) (local.get $p3)))
    (local.set $c (call $incAndK3 (local.get $p4) (local.get $targetK3)))
    (local.set $ab (call $incAndK3 (local.get $a) (local.get $b)))
    (call $incAndK3 (local.get $ab) (local.get $c))
  )
  (export "incKeyCanonicalK3" (func $incKeyCanonicalK3))

  ;; pure flow: incNoCachedAuthK3
  (func $incNoCachedAuthK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "incNoCachedAuthK3" (func $incNoCachedAuthK3))

  ;; pure flow: incArtifactIntegrityK3
  (func $incArtifactIntegrityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $incAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $incAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $incAndK3 (local.get $a) (local.get $b)))
    (call $incAndK3 (local.get $ab) (local.get $p4))
  )
  (export "incArtifactIntegrityK3" (func $incArtifactIntegrityK3))

  ;; pure flow: incSecurityRecheckK3
  (func $incSecurityRecheckK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local.set $a (call $incAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $incAndK3 (local.get $p2) (local.get $p3)))
    (call $incAndK3 (local.get $a) (local.get $b))
  )
  (export "incSecurityRecheckK3" (func $incSecurityRecheckK3))

  ;; pure flow: incStoreBoundK3
  (func $incStoreBoundK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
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
    (call $incAndK3 (i32.const 1) (local.get $p4))
  )
  (export "incStoreBoundK3" (func $incStoreBoundK3))

  ;; pure flow: incReuseGateK3
  (func $incReuseGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $incAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $incAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $incAndK3 (local.get $a) (local.get $b)))
    (call $incAndK3 (local.get $ab) (local.get $p4))
  )
  (export "incReuseGateK3" (func $incReuseGateK3))

  ;; pure flow: incSelectiveTestK3
  (func $incSelectiveTestK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (call $incAndK3 (i32.const 1) (local.get $p3))
  )
  (export "incSelectiveTestK3" (func $incSelectiveTestK3))

  ;; pure flow: incOutputBindingK3
  (func $incOutputBindingK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local.set $a (call $incAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $incAndK3 (local.get $p2) (local.get $p3)))
    (call $incAndK3 (local.get $a) (local.get $b))
  )
  (export "incOutputBindingK3" (func $incOutputBindingK3))

)