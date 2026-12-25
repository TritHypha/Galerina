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

  ;; pure flow: reportStatusCode
  (func $reportStatusCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "reportStatusCode" (func $reportStatusCode))

  ;; pure flow: blankTextVerdictK3
  (func $blankTextVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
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
  (export "blankTextVerdictK3" (func $blankTextVerdictK3))

  ;; pure flow: kindMismatchVerdictK3
  (func $kindMismatchVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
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
  (export "kindMismatchVerdictK3" (func $kindMismatchVerdictK3))

  ;; pure flow: storageUnknownVerdictK3
  (func $storageUnknownVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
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
  (export "storageUnknownVerdictK3" (func $storageUnknownVerdictK3))

  ;; pure flow: consoleModeCode
  (func $consoleModeCode (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "consoleModeCode" (func $consoleModeCode))

  ;; pure flow: consoleLevelAdmissionK3
  (func $consoleLevelAdmissionK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "consoleLevelAdmissionK3" (func $consoleLevelAdmissionK3))

  ;; pure flow: digestCountVerdictK3
  (func $digestCountVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "digestCountVerdictK3" (func $digestCountVerdictK3))

  ;; pure flow: routeAuthVerdictK3
  (func $routeAuthVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "routeAuthVerdictK3" (func $routeAuthVerdictK3))

)