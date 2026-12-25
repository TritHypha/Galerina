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

  ;; pure flow: exceedsBoundK3
  (func $exceedsBoundK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "exceedsBoundK3" (func $exceedsBoundK3))

  ;; pure flow: reachesBoundK3
  (func $reachesBoundK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "reachesBoundK3" (func $reachesBoundK3))

  ;; pure flow: jsonByteBoundExceededK3
  (func $jsonByteBoundExceededK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (param $p4 i64) (result i32)
    (if (i32.eq (call $exceedsBoundK3 (local.get $p0) (local.get $p1) (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $exceedsBoundK3 (local.get $p2) (local.get $p3) (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $exceedsBoundK3 (local.get $p0) (local.get $p1) (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $exceedsBoundK3 (local.get $p2) (local.get $p3) (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "jsonByteBoundExceededK3" (func $jsonByteBoundExceededK3))

  ;; pure flow: schemaVersionSupportedK3
  (func $schemaVersionSupportedK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "schemaVersionSupportedK3" (func $schemaVersionSupportedK3))

  ;; pure flow: jsonObjectShapeK3
  (func $jsonObjectShapeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "jsonObjectShapeK3" (func $jsonObjectShapeK3))

  ;; pure flow: walkContinuesK3
  (func $walkContinuesK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "walkContinuesK3" (func $walkContinuesK3))

  ;; pure flow: neighbourAdmitK3
  (func $neighbourAdmitK3 (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "neighbourAdmitK3" (func $neighbourAdmitK3))

)