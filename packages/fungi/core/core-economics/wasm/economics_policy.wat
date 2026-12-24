(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: perRecordLossUsd
  (func $perRecordLossUsd (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 138))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 142))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 155))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 160))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 178))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "perRecordLossUsd" (func $perRecordLossUsd))

  ;; pure flow: classificationVerdictK3
  (func $classificationVerdictK3 (param $p0 i32) (result i32)
    (local $loss i32)
    (local.set $loss (call $perRecordLossUsd (local.get $p0)))
    (if (i32.lt_s (local.get $loss) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "classificationVerdictK3" (func $classificationVerdictK3))

  ;; pure flow: riskModifiersUsd
  (func $riskModifiersUsd (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1710000))
          )
        )
        (return (i32.const 1040000))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 670000))
      )
    )
    (i32.const 0)
  )
  (export "riskModifiersUsd" (func $riskModifiersUsd))

  ;; pure flow: routeDecisionKind
  (func $routeDecisionKind (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p3) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 1)
  )
  (export "routeDecisionKind" (func $routeDecisionKind))

  ;; pure flow: routeVerdictK3
  (func $routeVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $kind i32)
    (local.set $kind (call $routeDecisionKind (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.lt_s (local.get $kind) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $kind) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $kind) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "routeVerdictK3" (func $routeVerdictK3))

  ;; pure flow: proofLevelVerdictK3
  (func $proofLevelVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "proofLevelVerdictK3" (func $proofLevelVerdictK3))

  ;; pure flow: vectorTierVerdictK3
  (func $vectorTierVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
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
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "vectorTierVerdictK3" (func $vectorTierVerdictK3))

  ;; pure flow: hardwareCeilingVerdictK3
  (func $hardwareCeilingVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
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
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "hardwareCeilingVerdictK3" (func $hardwareCeilingVerdictK3))

)