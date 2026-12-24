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

  ;; pure flow: holdRequestCode
  (func $holdRequestCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 8))
      )
    )
    (i32.const 0)
  )
  (export "holdRequestCode" (func $holdRequestCode))

  ;; pure flow: holdRequestVerdictK3
  (func $holdRequestVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $code i32)
    (local.set $code (call $holdRequestCode (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "holdRequestVerdictK3" (func $holdRequestVerdictK3))

  ;; pure flow: forbiddenActionCode
  (func $forbiddenActionCode (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 3))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 5))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 6))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "forbiddenActionCode" (func $forbiddenActionCode))

  ;; pure flow: forbiddenActionVerdictK3
  (func $forbiddenActionVerdictK3 (param $p0 i32) (result i32)
    (local $code i32)
    (local.set $code (call $forbiddenActionCode (local.get $p0)))
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "forbiddenActionVerdictK3" (func $forbiddenActionVerdictK3))

)