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

  ;; pure flow: isValidStatus
  (func $isValidStatus (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isValidStatus" (func $isValidStatus))

  ;; pure flow: mapAdmissionTrapCode
  (func $mapAdmissionTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isValidStatus (local.get $p0)) (i32.const 0))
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
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 0)
  )
  (export "mapAdmissionTrapCode" (func $mapAdmissionTrapCode))

  ;; pure flow: mapAdmissionVerdictK3
  (func $mapAdmissionVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $mapAdmissionTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "mapAdmissionVerdictK3" (func $mapAdmissionVerdictK3))

  ;; pure flow: mappingLiveTrapCode
  (func $mappingLiveTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isValidStatus (local.get $p0)) (i32.const 0))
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
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "mappingLiveTrapCode" (func $mappingLiveTrapCode))

  ;; pure flow: mappingLiveVerdictK3
  (func $mappingLiveVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $mappingLiveTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "mappingLiveVerdictK3" (func $mappingLiveVerdictK3))

  ;; pure flow: disposeAction
  (func $disposeAction (param $p0 i32) (result i32)
    (if (i32.eq (call $isValidStatus (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "disposeAction" (func $disposeAction))

  ;; pure flow: cleanupFailureTrapCode
  (func $cleanupFailureTrapCode (param $p0 i32) (result i32)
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
  (export "cleanupFailureTrapCode" (func $cleanupFailureTrapCode))

  ;; pure flow: cleanupFailureVerdictK3
  (func $cleanupFailureVerdictK3 (param $p0 i32) (result i32)
    (local $code i32)
    (local.set $code (call $cleanupFailureTrapCode (local.get $p0)))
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
  (export "cleanupFailureVerdictK3" (func $cleanupFailureVerdictK3))

)