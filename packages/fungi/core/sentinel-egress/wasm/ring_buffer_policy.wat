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

  ;; pure flow: capacityTrapCode
  (func $capacityTrapCode (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "capacityTrapCode" (func $capacityTrapCode))

  ;; pure flow: capacityVerdictK3
  (func $capacityVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    (local.set $code (call $capacityTrapCode (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "capacityVerdictK3" (func $capacityVerdictK3))

  ;; pure flow: pushVerdictK3
  (func $pushVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "pushVerdictK3" (func $pushVerdictK3))

  ;; pure flow: shouldAutoFlush
  (func $shouldAutoFlush (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "shouldAutoFlush" (func $shouldAutoFlush))

)