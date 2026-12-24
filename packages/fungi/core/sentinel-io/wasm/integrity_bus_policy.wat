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

  ;; pure flow: hmacKeyTrapCode
  (func $hmacKeyTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "hmacKeyTrapCode" (func $hmacKeyTrapCode))

  ;; pure flow: hmacKeyVerdictK3
  (func $hmacKeyVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $code i32)
    (local.set $code (call $hmacKeyTrapCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "hmacKeyVerdictK3" (func $hmacKeyVerdictK3))

  ;; pure flow: integrityGateTrapCode
  (func $integrityGateTrapCode (param $p0 i32) (result i32)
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
  (export "integrityGateTrapCode" (func $integrityGateTrapCode))

  ;; pure flow: integrityGateVerdictK3
  (func $integrityGateVerdictK3 (param $p0 i32) (result i32)
    (local $code i32)
    (local.set $code (call $integrityGateTrapCode (local.get $p0)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "integrityGateVerdictK3" (func $integrityGateVerdictK3))

  ;; pure flow: diskBusStreamTrapCode
  (func $diskBusStreamTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "diskBusStreamTrapCode" (func $diskBusStreamTrapCode))

  ;; pure flow: diskBusStreamVerdictK3
  (func $diskBusStreamVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $code i32)
    (local.set $code (call $diskBusStreamTrapCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "diskBusStreamVerdictK3" (func $diskBusStreamVerdictK3))

  ;; pure flow: photonicBusOpTrapCode
  (func $photonicBusOpTrapCode (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const -1)
  )
  (export "photonicBusOpTrapCode" (func $photonicBusOpTrapCode))

  ;; pure flow: photonicBusOpVerdictK3
  (func $photonicBusOpVerdictK3 (param $p0 i32) (result i32)
    (local $code i32)
    (local.set $code (call $photonicBusOpTrapCode (local.get $p0)))
    (if (i32.eq (local.get $code) (i32.const 9))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "photonicBusOpVerdictK3" (func $photonicBusOpVerdictK3))

  ;; pure flow: busIntegrityVerdictK3
  (func $busIntegrityVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "busIntegrityVerdictK3" (func $busIntegrityVerdictK3))

)