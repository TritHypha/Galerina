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

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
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
  (export "conditionVerdictK3" (func $conditionVerdictK3))

  ;; pure flow: negateK3
  (func $negateK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "negateK3" (func $negateK3))

  ;; pure flow: andK3
  (func $andK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "andK3" (func $andK3))

  ;; pure flow: finiteIncludeK3
  (func $finiteIncludeK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "finiteIncludeK3" (func $finiteIncludeK3))

  ;; pure flow: finiteSkipK3
  (func $finiteSkipK3 (param $p0 i32) (result i32)
    (call $negateK3 (call $conditionVerdictK3 (local.get $p0)))
  )
  (export "finiteSkipK3" (func $finiteSkipK3))

  ;; pure flow: undefinedSourceK3
  (func $undefinedSourceK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "undefinedSourceK3" (func $undefinedSourceK3))

  ;; pure flow: presentK3
  (func $presentK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "presentK3" (func $presentK3))

  ;; pure flow: truthyK3
  (func $truthyK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "truthyK3" (func $truthyK3))

  ;; pure flow: flagGaugeValue
  (func $flagGaugeValue (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "flagGaugeValue" (func $flagGaugeValue))

  ;; pure flow: stringSafeLabelK3
  (func $stringSafeLabelK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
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
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "stringSafeLabelK3" (func $stringSafeLabelK3))

  ;; pure flow: unsafeLabelSkipK3
  (func $unsafeLabelSkipK3 (param $p0 i32) (result i32)
    (call $negateK3 (local.get $p0))
  )
  (export "unsafeLabelSkipK3" (func $unsafeLabelSkipK3))

  ;; pure flow: labelDropK3
  (func $labelDropK3 (param $p0 i32) (result i32)
    (call $negateK3 (local.get $p0))
  )
  (export "labelDropK3" (func $labelDropK3))

  ;; pure flow: labelsKeptK3
  (func $labelsKeptK3 (param $p0 i32) (result i32)
    (call $negateK3 (call $conditionVerdictK3 (local.get $p0)))
  )
  (export "labelsKeptK3" (func $labelsKeptK3))

  ;; pure flow: seriesWithoutLabelsK3
  (func $seriesWithoutLabelsK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "seriesWithoutLabelsK3" (func $seriesWithoutLabelsK3))

  ;; pure flow: exporterRouteCode
  (func $exporterRouteCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 5)
  )
  (export "exporterRouteCode" (func $exporterRouteCode))

  ;; pure flow: readinessStatusCode
  (func $readinessStatusCode (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 200))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 200))
      )
    )
    (i32.const 503)
  )
  (export "readinessStatusCode" (func $readinessStatusCode))

  ;; pure flow: readinessBodyCode
  (func $readinessBodyCode (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 200))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 503))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "readinessBodyCode" (func $readinessBodyCode))

)