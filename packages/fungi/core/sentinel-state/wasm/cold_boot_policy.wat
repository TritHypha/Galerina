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

  ;; pure flow: restoreVerdict
  (func $restoreVerdict (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "restoreVerdict" (func $restoreVerdict))

  ;; pure flow: orchestratorConfigTrapCode
  (func $orchestratorConfigTrapCode (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 11))
      )
    )
    (i32.const 0)
  )
  (export "orchestratorConfigTrapCode" (func $orchestratorConfigTrapCode))

  ;; pure flow: orchestratorConfigVerdictK3
  (func $orchestratorConfigVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    (local.set $code (call $orchestratorConfigTrapCode (local.get $p0) (local.get $p1)))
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
  (export "orchestratorConfigVerdictK3" (func $orchestratorConfigVerdictK3))

  ;; pure flow: checkpointTrapCode
  (func $checkpointTrapCode (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const 12))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 0)
  )
  (export "checkpointTrapCode" (func $checkpointTrapCode))

  ;; pure flow: checkpointVerdictK3
  (func $checkpointVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    (local.set $code (call $checkpointTrapCode (local.get $p0) (local.get $p1)))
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
  (export "checkpointVerdictK3" (func $checkpointVerdictK3))

  ;; pure flow: restoreAuthorityCheckTrapCode
  (func $restoreAuthorityCheckTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 11))
      )
    )
    (i32.const 0)
  )
  (export "restoreAuthorityCheckTrapCode" (func $restoreAuthorityCheckTrapCode))

  ;; pure flow: restoreAuthorityCheckVerdictK3
  (func $restoreAuthorityCheckVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $restoreAuthorityCheckTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "restoreAuthorityCheckVerdictK3" (func $restoreAuthorityCheckVerdictK3))

  ;; pure flow: restoreGateTrapCode
  (func $restoreGateTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 12))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 13))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 12))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 12))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 0)
  )
  (export "restoreGateTrapCode" (func $restoreGateTrapCode))

  ;; pure flow: restoreGateVerdictK3
  (func $restoreGateVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $code i32)
    (local.set $code (call $restoreGateTrapCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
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
  (export "restoreGateVerdictK3" (func $restoreGateVerdictK3))

  ;; pure flow: persistedFloorTrapCode
  (func $persistedFloorTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 12))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 0)
  )
  (export "persistedFloorTrapCode" (func $persistedFloorTrapCode))

  ;; pure flow: persistedFloorVerdictK3
  (func $persistedFloorVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $persistedFloorTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "persistedFloorVerdictK3" (func $persistedFloorVerdictK3))

)