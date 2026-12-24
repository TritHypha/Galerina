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

  ;; pure flow: snapshotNameTrapCode
  (func $snapshotNameTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "snapshotNameTrapCode" (func $snapshotNameTrapCode))

  ;; pure flow: snapshotNameVerdictK3
  (func $snapshotNameVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $snapshotNameTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "snapshotNameVerdictK3" (func $snapshotNameVerdictK3))

  ;; pure flow: containmentTrapCode
  (func $containmentTrapCode (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "containmentTrapCode" (func $containmentTrapCode))

  ;; pure flow: containmentVerdictK3
  (func $containmentVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    (local.set $code (call $containmentTrapCode (local.get $p0) (local.get $p1)))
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
  (export "containmentVerdictK3" (func $containmentVerdictK3))

  ;; pure flow: specialFileTrapCode
  (func $specialFileTrapCode (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (i32.const 0)
  )
  (export "specialFileTrapCode" (func $specialFileTrapCode))

  ;; pure flow: specialFileVerdictK3
  (func $specialFileVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    (local.set $code (call $specialFileTrapCode (local.get $p0) (local.get $p1)))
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
  (export "specialFileVerdictK3" (func $specialFileVerdictK3))

  ;; pure flow: writeSizeTrapCode
  (func $writeSizeTrapCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 10))
      )
    )
    (i32.const 0)
  )
  (export "writeSizeTrapCode" (func $writeSizeTrapCode))

  ;; pure flow: writeSizeVerdictK3
  (func $writeSizeVerdictK3 (param $p0 i32) (result i32)
    (local $code i32)
    (local.set $code (call $writeSizeTrapCode (local.get $p0)))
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
  (export "writeSizeVerdictK3" (func $writeSizeVerdictK3))

  ;; pure flow: readGateTrapCode
  (func $readGateTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 8))
      )
    )
    (i32.const 0)
  )
  (export "readGateTrapCode" (func $readGateTrapCode))

  ;; pure flow: readGateVerdictK3
  (func $readGateVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $readGateTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "readGateVerdictK3" (func $readGateVerdictK3))

  ;; pure flow: scrubGateTrapCode
  (func $scrubGateTrapCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (i32.const 8))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 8))
      )
    )
    (i32.const 0)
  )
  (export "scrubGateTrapCode" (func $scrubGateTrapCode))

  ;; pure flow: scrubGateVerdictK3
  (func $scrubGateVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $scrubGateTrapCode (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "scrubGateVerdictK3" (func $scrubGateVerdictK3))

)