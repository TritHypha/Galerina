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

  ;; pure flow: diagnosticVerdictK3
  (func $diagnosticVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "diagnosticVerdictK3" (func $diagnosticVerdictK3))

  ;; pure flow: vectorElementTypeCode
  (func $vectorElementTypeCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "vectorElementTypeCode" (func $vectorElementTypeCode))

  ;; pure flow: vectorLanesCode
  (func $vectorLanesCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "vectorLanesCode" (func $vectorLanesCode))

  ;; pure flow: vectorTypeVerdictK3
  (func $vectorTypeVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c1 i32)
    (local $c2 i32)
    (local.set $c1 (call $vectorElementTypeCode (local.get $p0)))
    (if (i32.lt_s (local.get $c1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $c2 (call $vectorLanesCode (local.get $p1)))
    (if (i32.lt_s (local.get $c2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $c1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $c2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "vectorTypeVerdictK3" (func $vectorTypeVerdictK3))

  ;; pure flow: matrixRowsCode
  (func $matrixRowsCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "matrixRowsCode" (func $matrixRowsCode))

  ;; pure flow: matrixColumnsCode
  (func $matrixColumnsCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "matrixColumnsCode" (func $matrixColumnsCode))

  ;; pure flow: matrixTypeVerdictK3
  (func $matrixTypeVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c1 i32)
    (local $c2 i32)
    (local.set $c1 (call $matrixRowsCode (local.get $p0)))
    (if (i32.lt_s (local.get $c1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $c2 (call $matrixColumnsCode (local.get $p1)))
    (if (i32.lt_s (local.get $c2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $c1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $c2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "matrixTypeVerdictK3" (func $matrixTypeVerdictK3))

  ;; pure flow: tensorDimensionsPresenceCode
  (func $tensorDimensionsPresenceCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 0)
  )
  (export "tensorDimensionsPresenceCode" (func $tensorDimensionsPresenceCode))

  ;; pure flow: tensorDimensionCode
  (func $tensorDimensionCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "tensorDimensionCode" (func $tensorDimensionCode))

  ;; pure flow: tensorTypeVerdictK3
  (func $tensorTypeVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "tensorTypeVerdictK3" (func $tensorTypeVerdictK3))

  ;; pure flow: vectorOpNameCode
  (func $vectorOpNameCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const 0)
  )
  (export "vectorOpNameCode" (func $vectorOpNameCode))

  ;; pure flow: vectorOpShapeMismatchCode
  (func $vectorOpShapeMismatchCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 8))
      )
    )
    (i32.const 0)
  )
  (export "vectorOpShapeMismatchCode" (func $vectorOpShapeMismatchCode))

  ;; pure flow: vectorOpVerdictK3
  (func $vectorOpVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "vectorOpVerdictK3" (func $vectorOpVerdictK3))

  ;; pure flow: tensorOpNameCode
  (func $tensorOpNameCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 0)
  )
  (export "tensorOpNameCode" (func $tensorOpNameCode))

  ;; pure flow: tensorOpVerdictK3
  (func $tensorOpVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "tensorOpVerdictK3" (func $tensorOpVerdictK3))

)