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

  ;; pure flow: buildFlagsStrict
  (func $buildFlagsStrict (param $p0 i32) (param $p1 i32) (result i32)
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
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "buildFlagsStrict" (func $buildFlagsStrict))

  ;; pure flow: buildFlagsVerdictK3
  (func $buildFlagsVerdictK3 (param $p0 i32) (result i32)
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
  (export "buildFlagsVerdictK3" (func $buildFlagsVerdictK3))

  ;; pure flow: buildGateVerdictK3
  (func $buildGateVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p6)) (i32.const 0))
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
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p3) (i32.const 1))
          (then
            (if (i32.eq (local.get $p4) (i32.const 0))
              (then
                (return (i32.const -1))
              )
            )
            (if (i32.eq (local.get $p5) (i32.const 1))
              (then
                (if (i32.eq (local.get $p6) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                )
                (return (i32.const 1))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.eq (local.get $p4) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (i32.const 1))
          (then
            (if (i32.eq (local.get $p6) (i32.const 1))
              (then
                (return (i32.const -1))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "buildGateVerdictK3" (func $buildGateVerdictK3))

  ;; pure flow: appReportVerdictK3
  (func $appReportVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "appReportVerdictK3" (func $appReportVerdictK3))

)