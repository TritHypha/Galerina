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

  ;; pure flow: isGovernanceModeCode
  (func $isGovernanceModeCode (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isGovernanceModeCode" (func $isGovernanceModeCode))

  ;; pure flow: resolveGovernanceModeCode
  (func $resolveGovernanceModeCode (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isGovernanceModeCode (local.get $p1)) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const 0)
  )
  (export "resolveGovernanceModeCode" (func $resolveGovernanceModeCode))

  ;; pure flow: governanceDefaulted
  (func $governanceDefaulted (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (call $isGovernanceModeCode (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "governanceDefaulted" (func $governanceDefaulted))

  ;; pure flow: governanceInvalid
  (func $governanceInvalid (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isGovernanceModeCode (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "governanceInvalid" (func $governanceInvalid))

  ;; pure flow: governanceVerdictK3
  (func $governanceVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $inv i32)
    (local.set $inv (call $governanceInvalid (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $inv) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $inv) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "governanceVerdictK3" (func $governanceVerdictK3))

)