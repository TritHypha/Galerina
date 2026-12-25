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

  ;; pure flow: opEffectCode
  (func $opEffectCode (param $p0 i32) (result i32)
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
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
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
        (return (i32.const 2))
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
  (export "opEffectCode" (func $opEffectCode))

  ;; pure flow: opArity
  (func $opArity (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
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
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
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
  (export "opArity" (func $opArity))

  ;; pure flow: opPathPositions
  (func $opPathPositions (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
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
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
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
  (export "opPathPositions" (func $opPathPositions))

  ;; pure flow: opArgAccessKind
  (func $opArgAccessKind (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 4)) (then (i32.le_s (local.get $p0) (i32.const 9))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "opArgAccessKind" (func $opArgAccessKind))

  ;; pure flow: pathAccessMatches
  (func $pathAccessMatches (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "pathAccessMatches" (func $pathAccessMatches))

  ;; pure flow: blockCountVerdictK3
  (func $blockCountVerdictK3 (param $p0 i32) (result i32)
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "blockCountVerdictK3" (func $blockCountVerdictK3))

  ;; pure flow: parseLineLimitsVerdictK3
  (func $parseLineLimitsVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "parseLineLimitsVerdictK3" (func $parseLineLimitsVerdictK3))

  ;; pure flow: argsCountVerdictK3
  (func $argsCountVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "argsCountVerdictK3" (func $argsCountVerdictK3))

  ;; pure flow: checkOperationDecision
  (func $checkOperationDecision (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $arity i32)
    (local $eff i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $arity (call $opArity (local.get $p0)))
    (if (i32.lt_s (local.get $arity) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $eff (call $opEffectCode (local.get $p0)))
    (if (i32.lt_s (local.get $eff) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p2) (local.get $arity))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 0)
  )
  (export "checkOperationDecision" (func $checkOperationDecision))

  ;; pure flow: operationVerdictK3
  (func $operationVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "operationVerdictK3" (func $operationVerdictK3))

)