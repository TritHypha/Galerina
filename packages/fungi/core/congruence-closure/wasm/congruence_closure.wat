(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: ccAndK3
  (func $ccAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "ccAndK3" (func $ccAndK3))

  ;; pure flow: ccIndexK3
  (func $ccIndexK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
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
  (export "ccIndexK3" (func $ccIndexK3))

  ;; pure flow: ccReferenceK3
  (func $ccReferenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 31))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ccReferenceK3" (func $ccReferenceK3))

  ;; pure flow: ccConstantK3
  (func $ccConstantK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const -1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ccConstantK3" (func $ccConstantK3))

  ;; pure flow: ccModelValueK3
  (func $ccModelValueK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const -1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000032))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ccModelValueK3" (func $ccModelValueK3))

  ;; pure flow: ccFlowK3
  (func $ccFlowK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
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
  (export "ccFlowK3" (func $ccFlowK3))

  ;; pure flow: ccSameK3
  (func $ccSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccSameK3" (func $ccSameK3))

  ;; pure flow: ccAliasK3
  (func $ccAliasK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccAliasK3" (func $ccAliasK3))

  ;; pure flow: ccConstantsK3
  (func $ccConstantsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccConstantK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccConstantK3 (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccConstantsK3" (func $ccConstantsK3))

  ;; pure flow: ccSymbolsK3
  (func $ccSymbolsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccSymbolsK3" (func $ccSymbolsK3))

  ;; pure flow: ccPremiseK3
  (func $ccPremiseK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ccPremiseK3" (func $ccPremiseK3))

  ;; pure flow: ccDirectedK3
  (func $ccDirectedK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ccDirectedK3" (func $ccDirectedK3))

  ;; pure flow: ccTransitiveK3
  (func $ccTransitiveK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (i32.ne (local.get $p0) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ccTransitiveK3" (func $ccTransitiveK3))

  ;; pure flow: ccCongruenceK3
  (func $ccCongruenceK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 15))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccCongruenceK3" (func $ccCongruenceK3))

  ;; pure flow: ccModelEqualK3
  (func $ccModelEqualK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $ccModelValueK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccModelValueK3 (local.get $p1)) (i32.const 1))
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
  (export "ccModelEqualK3" (func $ccModelEqualK3))

  ;; pure flow: ccModelDistinctK3
  (func $ccModelDistinctK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $ccModelValueK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccModelValueK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccModelDistinctK3" (func $ccModelDistinctK3))

  ;; pure flow: ccModelConstantK3
  (func $ccModelConstantK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $ccConstantK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccModelValueK3 (local.get $p1)) (i32.const 1))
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
  (export "ccModelConstantK3" (func $ccModelConstantK3))

  ;; pure flow: ccArgumentsK3
  (func $ccArgumentsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $ccModelValueK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccModelValueK3 (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "ccArgumentsK3" (func $ccArgumentsK3))

  ;; pure flow: ccModelCongruenceK3
  (func $ccModelCongruenceK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $ccModelValueK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccModelValueK3 (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "ccModelCongruenceK3" (func $ccModelCongruenceK3))

  ;; pure flow: ccConstantConflictK3
  (func $ccConstantConflictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccConstantK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $ccConstantK3 (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccConstantConflictK3" (func $ccConstantConflictK3))

  ;; pure flow: ccDisequalityConflictK3
  (func $ccDisequalityConflictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p0) (local.get $p2))
      (then
        (if (i32.eq (local.get $p1) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (local.get $p3))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "ccDisequalityConflictK3" (func $ccDisequalityConflictK3))

  ;; pure flow: ccReleaseK3
  (func $ccReleaseK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (call $ccAndK3 (local.get $p0) (call $ccAndK3 (local.get $p1) (call $ccAndK3 (local.get $p2) (call $ccAndK3 (local.get $p3) (local.get $p4)))))
  )
  (export "ccReleaseK3" (func $ccReleaseK3))

  ;; pure flow: ccAdmitK3
  (func $ccAdmitK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $ccEvidenceK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $ccRefuteK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $ccRefuteK3 (local.get $p1)))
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
  (export "ccAdmitK3" (func $ccAdmitK3))

  ;; pure flow: ccRefuteK3
  (func $ccRefuteK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "ccRefuteK3" (func $ccRefuteK3))

  ;; pure flow: ccEvidenceK3
  (func $ccEvidenceK3 (param $p0 i32) (result i32)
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
  (export "ccEvidenceK3" (func $ccEvidenceK3))

  ;; pure flow: ccExitK3
  (func $ccExitK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ccExitK3" (func $ccExitK3))

)