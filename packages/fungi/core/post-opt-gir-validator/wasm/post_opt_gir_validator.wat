(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: pogvExitK3
  (func $pogvExitK3 (param $p0 i32) (result i32)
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
  (export "pogvExitK3" (func $pogvExitK3))

  ;; pure flow: pogvAndK3
  (func $pogvAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.gt_s (local.get $p0) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.lt_s (local.get $p1) (i32.const -1))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.gt_s (local.get $p1) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.eq (local.get $p0) (i32.const -1))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.eq (local.get $p1) (i32.const -1))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (if (i32.eq (local.get $p0) (i32.const 0))
                              (then
                                (return (i32.const 0))
                              )
                              (else
                                (return (if (result i32) (i32.eq (local.get $p1) (i32.const 0))
                                  (then (i32.const 0))
                                  (else (i32.const 1))
                                ))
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
  (export "pogvAndK3" (func $pogvAndK3))

  ;; pure flow: pogvWitnessKindK3
  (func $pogvWitnessKindK3 (param $p0 i32) (result i32)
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
  (export "pogvWitnessKindK3" (func $pogvWitnessKindK3))

  ;; pure flow: pogvStructuralPreservationK3
  (func $pogvStructuralPreservationK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $ab i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (local.set $c (call $pogvAndK3 (local.get $p4) (local.get $p5)))
    (local.set $ab (call $pogvAndK3 (local.get $a) (local.get $b)))
    (call $pogvAndK3 (local.get $ab) (local.get $c))
  )
  (export "pogvStructuralPreservationK3" (func $pogvStructuralPreservationK3))

  ;; pure flow: pogvSecurityInvariantPreservationK3
  (func $pogvSecurityInvariantPreservationK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $pogvAndK3 (local.get $a) (local.get $b)))
    (call $pogvAndK3 (local.get $ab) (local.get $p4))
  )
  (export "pogvSecurityInvariantPreservationK3" (func $pogvSecurityInvariantPreservationK3))

  ;; pure flow: pogvWitnessSoundnessK3
  (func $pogvWitnessSoundnessK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.lt_s (local.get $p4) (i32.const 0))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.gt_s (local.get $p4) (i32.const 0))
              (then
                (return (i32.const -1))
              )
              (else
                (return (if (result i32) (i32.eq (local.get $p0) (i32.const 0))
                  (then (call $pogvAndK3 (local.get $p1) (local.get $p5)))
                  (else (block (result i32)
      (local.set $a (call $pogvAndK3 (local.get $p1) (local.get $p2)))
      (local.set $b (call $pogvAndK3 (local.get $p3) (local.get $p5)))
      (call $pogvAndK3 (local.get $a) (local.get $b))
    ))
                ))
              )
            )
          )
        )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "pogvWitnessSoundnessK3" (func $pogvWitnessSoundnessK3))

  ;; pure flow: pogvPostOptPairGateK3
  (func $pogvPostOptPairGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (call $pogvAndK3 (local.get $a) (local.get $b))
  )
  (export "pogvPostOptPairGateK3" (func $pogvPostOptPairGateK3))

  ;; pure flow: pogvVerifiedUnitMintK3
  (func $pogvVerifiedUnitMintK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (i32.const 0))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 2))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 3))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 4))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 5))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 6))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
      )
      (else
    (if (i32.eq (local.get $p4) (i32.const 7))
      (then
        (return (call $pogvAndK3 (call $pogvAndK3 (local.get $p0) (local.get $p1)) (call $pogvAndK3 (local.get $p2) (local.get $p3))))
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
  (export "pogvVerifiedUnitMintK3" (func $pogvVerifiedUnitMintK3))

  ;; pure flow: pogvBackendAdmissionGateK3
  (func $pogvBackendAdmissionGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $pogvAndK3 (local.get $a) (local.get $b)))
    (call $pogvAndK3 (local.get $ab) (local.get $p4))
  )
  (export "pogvBackendAdmissionGateK3" (func $pogvBackendAdmissionGateK3))

  ;; pure flow: pogvBoundBackendGateK3
  (func $pogvBoundBackendGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $sourceAndUnit i32)
    (local $outputAndRewrite i32)
    (local $bound i32)
    (local $verdict i32)
    (local.set $sourceAndUnit (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $outputAndRewrite (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (local.set $bound (call $pogvAndK3 (local.get $sourceAndUnit) (local.get $outputAndRewrite)))
    (local.set $verdict (call $pogvAndK3 (local.get $bound) (local.get $p4)))
    (if (i32.eq (local.get $verdict) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $verdict) (i32.const 0))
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
  (export "pogvBoundBackendGateK3" (func $pogvBoundBackendGateK3))

  ;; pure flow: pogvCfgGuardPlacementK3
  (func $pogvCfgGuardPlacementK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $pogvAndK3 (local.get $a) (local.get $b)))
    (call $pogvAndK3 (local.get $ab) (local.get $p4))
  )
  (export "pogvCfgGuardPlacementK3" (func $pogvCfgGuardPlacementK3))

  ;; pure flow: pogvIntervalCertBindingK3
  (func $pogvIntervalCertBindingK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local $abc i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $pogvAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $pogvAndK3 (local.get $a) (local.get $b)))
    (local.set $abc (call $pogvAndK3 (local.get $ab) (local.get $p4)))
    (if (i32.eq (local.get $p5) (i32.const -1))
      (then
        (return (local.get $abc))
      )
      (else
        (if (i32.eq (local.get $p5) (i32.const 0))
          (then
            (return (call $pogvAndK3 (local.get $abc) (i32.const 0)))
          )
          (else
            (return (if (result i32) (i32.eq (local.get $p5) (i32.const 1))
              (then (call $pogvAndK3 (local.get $abc) (i32.const 0)))
              (else (i32.const -1))
            ))
          )
        )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "pogvIntervalCertBindingK3" (func $pogvIntervalCertBindingK3))

  ;; pure flow: pogvSecurityInvariantV2K3
  (func $pogvSecurityInvariantV2K3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $base i32)
    (local $slice91 i32)
    (local.set $base (call $pogvSecurityInvariantPreservationK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
    (local.set $slice91 (call $pogvAndK3 (local.get $p5) (local.get $p6)))
    (call $pogvAndK3 (local.get $base) (local.get $slice91))
  )
  (export "pogvSecurityInvariantV2K3" (func $pogvSecurityInvariantV2K3))

  ;; pure flow: pogvFullBlockLoweringGateK3
  (func $pogvFullBlockLoweringGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    (local.set $a (call $pogvAndK3 (local.get $p0) (local.get $p1)))
    (call $pogvAndK3 (local.get $a) (local.get $p2))
  )
  (export "pogvFullBlockLoweringGateK3" (func $pogvFullBlockLoweringGateK3))

)